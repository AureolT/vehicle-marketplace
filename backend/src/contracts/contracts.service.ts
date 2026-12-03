import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { CONTRACT_UNAVAILABLE } from '../common/http/error-codes.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { VerificationService } from '../verification/verification.service.js';
import { type BookingParty, bookingPartyOf } from './booking-party.js';
import {
  buildContractContent,
  type ContractContent,
  contractFingerprint,
  type ContractInput,
} from './contract-content.js';
import { renderContractPdf } from './contract-pdf.js';
import type { ContractView } from './contracts.schemas.js';

const bookingForContract = {
  vehicle: {
    select: {
      make: true,
      model: true,
      year: true,
      color: true,
      registrationNumber: true,
      district: true,
      city: { select: { name: true } },
    },
  },
  renter: { select: { firstName: true, lastName: true } },
  ownerUser: { select: { firstName: true, lastName: true } },
  agency: { select: { name: true, city: true, status: true } },
  respondedBy: { select: { firstName: true, lastName: true } },
  contract: true,
} satisfies Prisma.BookingInclude;

type BookingForContract = Prisma.BookingGetPayload<{ include: typeof bookingForContract }>;

const DRAFT_STATUSES = ['PENDING', 'ACCEPTED'];
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
const fullName = (person: { firstName: string; lastName: string }) =>
  `${person.firstName} ${person.lastName}`;

@Injectable()
export class ContractsService {
  private readonly logger = new Logger(ContractsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly verification: VerificationService,
    private readonly audit: AuditService,
  ) {}

  // Fige le contrat d'une réservation payée. Appelé juste après la confirmation ; sans effet s'il existe
  // déjà. Ne bloque jamais la confirmation : un contrat manquant est produit à la première consultation.
  async freeze(bookingId: string): Promise<void> {
    try {
      const booking = await this.load(bookingId);
      if (booking) await this.ensureFrozen(booking);
    } catch (error) {
      this.logger.error(`Contrat non produit pour la réservation ${bookingId}`, error);
    }
  }

  async view(userId: string, bookingId: string): Promise<ContractView> {
    const booking = await this.load(bookingId);
    const party = booking && (await bookingPartyOf(this.prisma, userId, booking));
    if (!booking || !party) throw new NotFoundException('Réservation introuvable.');
    if (booking.paidAt) {
      const contract = await this.ensureFrozen(booking);
      if (contractFingerprint(contract.content) !== contract.sha256) {
        this.logger.error(`Empreinte du contrat ${contract.id} différente de son contenu`);
        throw new InternalServerErrorException('Le contrat ne correspond plus à son empreinte.');
      }
      return this.toView(booking, contract.content as unknown as ContractContent, party, {
        status: 'ACCEPTED',
        sha256: contract.sha256,
        frozenAt: contract.createdAt,
      });
    }
    if (DRAFT_STATUSES.includes(booking.status) && party !== 'DRIVER') {
      const content = buildContractContent(await this.input(booking, null));
      return this.toView(booking, content, party, {
        status: 'DRAFT',
        sha256: null,
        frozenAt: null,
      });
    }
    throw new ConflictException({
      message: 'Cette réservation n’a pas de contrat : elle n’a pas été payée.',
      code: CONTRACT_UNAVAILABLE,
    });
  }

  async pdf(userId: string, bookingId: string) {
    const contract = await this.view(userId, bookingId);
    const file = await renderContractPdf(contract);
    await this.audit.record({
      action: 'contract.downloaded',
      actorId: userId,
      targetType: 'booking',
      targetId: bookingId,
      metadata: { status: contract.status, sha256: contract.sha256 },
    });
    return {
      file,
      filename: `contrat-${contract.reference}${contract.status === 'DRAFT' ? '-projet' : ''}.pdf`,
    };
  }

  private load(bookingId: string) {
    return this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: bookingForContract,
    });
  }

  private async ensureFrozen(booking: BookingForContract) {
    if (booking.contract) return booking.contract;
    if (!booking.paidAt || !booking.respondedAt) {
      throw new ConflictException({
        message: 'Cette réservation n’a pas de contrat : elle n’a pas été payée.',
        code: CONTRACT_UNAVAILABLE,
      });
    }
    const content = buildContractContent(await this.input(booking, booking.paidAt));
    const sha256 = contractFingerprint(content);
    const contract = await this.prisma.contract.upsert({
      where: { bookingId: booking.id },
      create: {
        bookingId: booking.id,
        templateVersion: content.templateVersion,
        content: content as unknown as Prisma.InputJsonObject,
        sha256,
        ownerAcceptedAt: booking.respondedAt,
        ownerAcceptedById: booking.respondedById,
        renterAcceptedAt: booking.paidAt,
      },
      update: {},
    });
    if (contract.sha256 === sha256) {
      await this.audit.record({
        action: 'contract.created',
        targetType: 'booking',
        targetId: booking.id,
        metadata: { templateVersion: content.templateVersion, sha256 },
      });
    }
    return contract;
  }

  private async input(booking: BookingForContract, paidAt: Date | null): Promise<ContractInput> {
    const [identityVerified, driverLicenseVerified, ownerIdentityVerified, holder] =
      await Promise.all([
        this.verification.isPersonVerified(booking.renterId, 'IDENTITY'),
        this.verification.isPersonVerified(booking.renterId, 'DRIVER_LICENSE'),
        booking.ownerUserId
          ? this.verification.isPersonVerified(booking.ownerUserId, 'IDENTITY')
          : false,
        booking.agencyId
          ? this.prisma.agencyMember.findFirst({
              where: { agencyId: booking.agencyId, role: 'OWNER' },
              select: { user: { select: { firstName: true, lastName: true } } },
            })
          : null,
      ]);
    const owner: ContractInput['owner'] = booking.agency
      ? {
          kind: 'AGENCY',
          name: booking.agency.name,
          city: booking.agency.city,
          verified: booking.agency.status === 'VERIFIED',
          representedBy: holder ? fullName(holder.user) : null,
        }
      : {
          kind: 'OWNER',
          firstName: booking.ownerUser!.firstName,
          lastName: booking.ownerUser!.lastName,
          identityVerified: ownerIdentityVerified,
        };
    const accepted =
      booking.respondedAt &&
      ['ACCEPTED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'].includes(booking.status);
    return {
      reference: booking.reference,
      owner,
      ownerAcceptedBy: booking.agency && booking.respondedBy ? fullName(booking.respondedBy) : null,
      renter: {
        firstName: booking.renter.firstName,
        lastName: booking.renter.lastName,
        identityVerified,
        driverLicenseVerified,
      },
      vehicle: {
        make: booking.vehicle.make,
        model: booking.vehicle.model,
        year: booking.vehicle.year,
        color: booking.vehicle.color,
        registrationNumber: booking.vehicle.registrationNumber,
        city: booking.vehicle.city.name,
        district: booking.vehicle.district,
      },
      startsOn: isoDay(booking.startsOn),
      endsOn: isoDay(booking.endsOn),
      days: booking.days,
      withDriver: booking.withDriver,
      dailyMileageLimitKm: booking.dailyMileageLimitKm,
      price: {
        currency: booking.currency,
        dailyPrice: booking.dailyPrice,
        baseAmount: booking.baseAmount,
        discountPercent: booking.discountPercent,
        discountAmount: booking.discountAmount,
        driverAmount: booking.driverAmount,
        totalAmount: booking.totalAmount,
        depositAmount: booking.depositAmount,
        commissionRateBps: booking.commissionRateBps,
      },
      ownerAcceptedAt: accepted ? booking.respondedAt!.toISOString() : null,
      renterAcceptedAt: paidAt ? paidAt.toISOString() : null,
    };
  }

  private toView(
    booking: BookingForContract,
    content: ContractContent,
    party: BookingParty,
    frozen: { status: 'DRAFT' | 'ACCEPTED'; sha256: string | null; frozenAt: Date | null },
  ): ContractView {
    const driver = party === 'DRIVER';
    return {
      status: frozen.status,
      bookingId: booking.id,
      reference: content.reference,
      templateVersion: content.templateVersion,
      sha256: frozen.sha256,
      frozenAt: frozen.frozenAt?.toISOString() ?? null,
      cancelledAt:
        booking.status === 'CANCELLED' ? (booking.cancelledAt?.toISOString() ?? null) : null,
      owner: content.owner,
      renter: content.renter,
      vehicle: content.vehicle,
      period: content.period,
      price: driver ? null : content.price,
      clauses: content.clauses
        .filter((clause) => !driver || !clause.money)
        .map(({ id, title, text }) => ({ id, title, text })),
      acceptances: content.acceptances,
    };
  }
}
