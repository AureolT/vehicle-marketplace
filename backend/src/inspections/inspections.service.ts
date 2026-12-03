import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AgencyAccess } from '../agencies/agency-access.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import { bookingManagers, formatFcfa, period, shortName } from '../bookings/booking-messages.js';
import {
  INSPECTION_CHANGED,
  INSPECTION_CLOSED,
  INSPECTION_INCOMPLETE,
  PHONE_NOT_VERIFIED,
} from '../common/http/error-codes.js';
import type { Env } from '../config/env.schema.js';
import { type BookingParty, bookingPartyOf } from '../contracts/booking-party.js';
import { FileStorage } from '../files/file-storage.js';
import { detectContentType } from '../files/file-type.js';
import type { UploadedBinary } from '../files/files.service.js';
import { FILE_POLICY } from '../files/files.schemas.js';
import type { InspectionFileKind, InspectionKind, Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OtpService } from '../otp/otp.service.js';
import { maskedPhone } from '../payments/payment-labels.js';
import { PayoutsService } from '../payments/payouts.service.js';
import { TransfersService } from '../payments/transfers.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RateLimiter } from '../redis/rate-limiter.service.js';
import {
  departureWindow,
  INSPECTION_POLICY,
  type InspectionSettings,
  inspectionSettings,
  missingViews,
  notProvidedFrom,
  type RequiredView,
} from './inspection-rules.js';
import type {
  Difference,
  InspectionKindParam,
  InspectionReadings,
  InspectionStateView,
  NewDamage,
  SignInspection,
} from './inspections.schemas.js';

const VIEW_LABELS: Record<RequiredView, string> = {
  FRONT: 'avant',
  BACK: 'arrière',
  LEFT: 'côté gauche',
  RIGHT: 'côté droit',
  DASHBOARD: 'tableau de bord',
  INTERIOR_FRONT: 'intérieur avant',
  INTERIOR_BACK: 'intérieur arrière',
  TRUNK: 'coffre',
};

const KIND_LABELS: Record<InspectionKind, string> = {
  DEPARTURE: 'de départ',
  RETURN: 'de retour',
};

const dateTime = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Africa/Porto-Novo',
});

const SINGLE_FILE_KINDS: InspectionFileKind[] = [
  ...INSPECTION_POLICY.requiredViews,
  'RETENTION_PROOF',
];
const MAX_UPLOADS_PER_HOUR = 120;
const MAX_PHOTOS_PER_DAMAGE = 3;

const bookingForInspection = {
  vehicle: { select: { make: true, model: true } },
  renter: { select: { firstName: true, lastName: true, phone: true, phoneVerifiedAt: true } },
} satisfies Prisma.BookingInclude;

type BookingForInspection = Prisma.BookingGetPayload<{ include: typeof bookingForInspection }>;

const inspectionInclude = {
  files: { orderBy: { createdAt: 'asc' } },
  damages: { orderBy: { createdAt: 'asc' }, include: { files: { orderBy: { createdAt: 'asc' } } } },
  remarks: {
    orderBy: { createdAt: 'asc' },
    include: { author: { select: { firstName: true, lastName: true } } },
  },
  submittedBy: { select: { firstName: true, lastName: true } },
} satisfies Prisma.InspectionInclude;

type InspectionRow = Prisma.InspectionGetPayload<{ include: typeof inspectionInclude }>;

const kindOf = (param: InspectionKindParam): InspectionKind =>
  param === 'departure' ? 'DEPARTURE' : 'RETURN';
const slugOf = (kind: InspectionKind) => (kind === 'DEPARTURE' ? 'depart' : 'retour');

export const renterInspectionLink = (bookingId: string, kind: InspectionKind) =>
  `/compte/reservations/${bookingId}/etat-des-lieux/${slugOf(kind)}`;
export const managerInspectionLink = (bookingId: string, kind: InspectionKind) =>
  `/compte/demandes/${bookingId}/etat-des-lieux/${slugOf(kind)}`;

@Injectable()
export class InspectionsService {
  private readonly logger = new Logger(InspectionsService.name);
  readonly settings: InspectionSettings;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly rateLimiter: RateLimiter,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly otp: OtpService,
    private readonly payouts: PayoutsService,
    private readonly transfers: TransfersService,
    private readonly agencies: AgencyAccess,
    config: ConfigService<Env, true>,
  ) {
    this.settings = inspectionSettings(config);
  }

  async state(
    user: AuthenticatedUser,
    bookingId: string,
    param: InspectionKindParam,
    now = new Date(),
  ): Promise<InspectionStateView> {
    const kind = kindOf(param);
    const { booking, party } = await this.access(user.id, bookingId);
    const inspection = await this.prisma.inspection.findUnique({
      where: { bookingId_kind: { bookingId, kind } },
      include: inspectionInclude,
    });
    const window = departureWindow(booking, this.settings);
    const open = this.openProblem(kind, booking, now) === null;
    const sent = (inspection?.version ?? 0) > 0;
    const from = notProvidedFrom(booking.startsOn, this.settings);
    return {
      kind,
      party,
      bookingStatus: booking.status,
      opensAt: window.opensAt.toISOString(),
      closesAt: window.closesAt.toISOString(),
      editable: party !== 'RENTER' && open && (!inspection || inspection.status === 'DRAFT'),
      signable: open && inspection?.status === 'SUBMITTED',
      renterPhone:
        party !== 'RENTER' && booking.renter.phoneVerifiedAt
          ? maskedPhone(booking.renter.phone!)
          : null,
      notProvided:
        kind === 'DEPARTURE' && party === 'RENTER'
          ? {
              from: from.toISOString(),
              allowed:
                booking.status === 'CONFIRMED' && now >= from && now < window.closesAt && !sent,
            }
          : null,
      // Le locataire ne voit l'état des lieux qu'une fois envoyé au moins une fois.
      inspection: inspection && (party !== 'RENTER' || sent) ? await this.toView(inspection) : null,
    };
  }

  async saveReadings(
    user: AuthenticatedUser,
    bookingId: string,
    param: InspectionKindParam,
    input: InspectionReadings,
  ) {
    const kind = kindOf(param);
    const { booking } = await this.editor(user, bookingId, kind);
    const draft = await this.draft(booking, kind);
    await this.prisma.$transaction(async (tx) => {
      await this.lockDraft(tx, draft.id);
      await tx.inspection.update({
        where: { id: draft.id },
        data: {
          ...(input.odometerKm !== undefined && { odometerKm: input.odometerKm }),
          ...(input.fuelLevel !== undefined && { fuelLevel: input.fuelLevel }),
          ...(input.cleanliness !== undefined && { cleanliness: input.cleanliness }),
          ...(input.equipment !== undefined && { equipment: [...new Set(input.equipment)] }),
          ...(input.notes !== undefined && { notes: input.notes || null }),
        },
      });
    });
    return this.state(user, bookingId, param);
  }

  async addFile(
    user: AuthenticatedUser,
    bookingId: string,
    param: InspectionKindParam,
    body: { kind: InspectionFileKind; damageId?: string },
    file: UploadedBinary | undefined,
  ) {
    const kind = kindOf(param);
    if (!file || file.size === 0) throw new BadRequestException('file: fichier manquant');
    const contentType = detectContentType(file.buffer);
    if (!contentType) {
      throw new BadRequestException('file: formats acceptés : JPEG, PNG ou WebP');
    }
    if (contentType === 'application/pdf' && body.kind !== 'RETENTION_PROOF') {
      throw new BadRequestException('file: une photo (JPEG, PNG ou WebP) est attendue');
    }
    if (body.kind === 'RETENTION_PROOF' && kind !== 'RETURN') {
      throw new BadRequestException(
        'kind: le justificatif d’une retenue va avec l’état des lieux de retour',
      );
    }
    if ((body.kind === 'DAMAGE') !== (body.damageId !== undefined)) {
      throw new BadRequestException(
        'damageId: obligatoire pour la photo d’un dégât, et seulement pour elle',
      );
    }
    const { booking } = await this.editor(user, bookingId, kind);
    const { allowed, retryAfterSeconds } = await this.rateLimiter.consume(
      `inspections:user:${user.id}`,
      MAX_UPLOADS_PER_HOUR,
      3600,
    );
    if (!allowed) {
      throw new HttpException(
        `Trop de photos envoyées. Réessayez dans ${Math.ceil(retryAfterSeconds / 60)} min.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const draft = await this.draft(booking, kind);

    const storageKey = `inspections/${bookingId}/${randomUUID()}`;
    await this.storage.put(storageKey, file.buffer, contentType);
    let replaced: string | null = null;
    try {
      await this.prisma.$transaction(async (tx) => {
        await this.lockDraft(tx, draft.id);
        if (body.kind === 'EXTRA') {
          const extras = await tx.inspectionFile.count({
            where: { inspectionId: draft.id, kind: 'EXTRA' },
          });
          if (extras >= INSPECTION_POLICY.maxExtraPhotos) {
            throw new ConflictException(
              `${INSPECTION_POLICY.maxExtraPhotos} photos en plus au maximum.`,
            );
          }
        }
        if (body.damageId) {
          const damage = await tx.inspectionDamage.findFirst({
            where: { id: body.damageId, inspectionId: draft.id },
            include: { _count: { select: { files: true } } },
          });
          if (!damage) throw new NotFoundException('Dégât introuvable.');
          if (damage._count.files >= MAX_PHOTOS_PER_DAMAGE) {
            throw new ConflictException(`${MAX_PHOTOS_PER_DAMAGE} photos par dégât au maximum.`);
          }
        }
        if (SINGLE_FILE_KINDS.includes(body.kind)) {
          const previous = await tx.inspectionFile.findFirst({
            where: { inspectionId: draft.id, kind: body.kind },
          });
          if (previous) {
            await tx.inspectionFile.delete({ where: { id: previous.id } });
            replaced = previous.storageKey;
          }
        }
        await tx.inspectionFile.create({
          data: {
            inspectionId: draft.id,
            kind: body.kind,
            damageId: body.damageId ?? null,
            contentType,
            size: file.size,
            sha256: createHash('sha256').update(file.buffer).digest('hex'),
            storageKey,
            uploadedById: user.id,
          },
        });
      });
    } catch (error) {
      await this.removeObject(storageKey);
      throw error;
    }
    if (replaced) await this.removeObject(replaced);
    return this.state(user, bookingId, param);
  }

  async removeFile(
    user: AuthenticatedUser,
    bookingId: string,
    param: InspectionKindParam,
    fileId: string,
  ) {
    const kind = kindOf(param);
    const { booking } = await this.editor(user, bookingId, kind);
    const draft = await this.draft(booking, kind);
    const removed = await this.prisma.$transaction(async (tx) => {
      await this.lockDraft(tx, draft.id);
      const file = await tx.inspectionFile.findFirst({
        where: { id: fileId, inspectionId: draft.id },
      });
      if (!file) throw new NotFoundException('Photo introuvable.');
      await tx.inspectionFile.delete({ where: { id: file.id } });
      return file.storageKey;
    });
    await this.removeObject(removed);
    return this.state(user, bookingId, param);
  }

  async addDamage(
    user: AuthenticatedUser,
    bookingId: string,
    param: InspectionKindParam,
    input: NewDamage,
  ) {
    const kind = kindOf(param);
    const { booking } = await this.editor(user, bookingId, kind);
    const draft = await this.draft(booking, kind);
    await this.prisma.$transaction(async (tx) => {
      await this.lockDraft(tx, draft.id);
      const count = await tx.inspectionDamage.count({ where: { inspectionId: draft.id } });
      if (count >= INSPECTION_POLICY.maxDamages) {
        throw new ConflictException(`${INSPECTION_POLICY.maxDamages} dégâts au maximum.`);
      }
      await tx.inspectionDamage.create({ data: { inspectionId: draft.id, ...input } });
    });
    return this.state(user, bookingId, param);
  }

  async removeDamage(
    user: AuthenticatedUser,
    bookingId: string,
    param: InspectionKindParam,
    damageId: string,
  ) {
    const kind = kindOf(param);
    const { booking } = await this.editor(user, bookingId, kind);
    const draft = await this.draft(booking, kind);
    const keys = await this.prisma.$transaction(async (tx) => {
      await this.lockDraft(tx, draft.id);
      const damage = await tx.inspectionDamage.findFirst({
        where: { id: damageId, inspectionId: draft.id },
        include: { files: { select: { storageKey: true } } },
      });
      if (!damage) throw new NotFoundException('Dégât introuvable.');
      await tx.inspectionDamage.delete({ where: { id: damage.id } });
      return damage.files.map((file) => file.storageKey);
    });
    await Promise.all(keys.map((key) => this.removeObject(key)));
    return this.state(user, bookingId, param);
  }

  // Envoi par le loueur : vaut sa signature. Vérifie que tout est rempli, puis prévient le locataire.
  async submit(
    user: AuthenticatedUser,
    bookingId: string,
    param: InspectionKindParam,
    context: RequestContext,
  ) {
    const kind = kindOf(param);
    await this.editor(user, bookingId, kind);
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const booking = await this.lockBooking(tx, bookingId);
      const problem = this.openProblem(kind, booking, now);
      if (problem) throw new ConflictException({ message: problem, code: INSPECTION_CLOSED });
      const inspection = await tx.inspection.findUnique({
        where: { bookingId_kind: { bookingId, kind } },
        include: { files: true, damages: { include: { _count: { select: { files: true } } } } },
      });
      if (!inspection)
        throw new UnprocessableEntityException({
          message: 'Commencez par les photos.',
          code: INSPECTION_INCOMPLETE,
        });
      await this.lockDraft(tx, inspection.id);
      const missing = missingViews(inspection.files.map((file) => file.kind));
      const gaps = [
        ...missing.map((view) => `photo ${VIEW_LABELS[view]}`),
        ...(inspection.odometerKm === null ? ['kilométrage'] : []),
        ...(inspection.fuelLevel === null ? ['carburant'] : []),
        ...(inspection.cleanliness === null ? ['propreté'] : []),
        ...inspection.damages
          .filter((damage) => damage._count.files === 0)
          .map((damage) => `photo du dégât « ${damage.area} »`),
      ];
      if (gaps.length > 0) {
        throw new UnprocessableEntityException({
          message: `Il manque : ${gaps.join(', ')}.`,
          code: INSPECTION_INCOMPLETE,
        });
      }
      const updated = await tx.inspection.update({
        where: { id: inspection.id },
        data: {
          status: 'SUBMITTED',
          version: { increment: 1 },
          submittedAt: now,
          submittedById: user.id,
        },
      });
      const notification = await this.notifications.record(
        {
          userId: booking.renterId,
          type: 'INSPECTION_TO_SIGN',
          title: `État des lieux ${KIND_LABELS[kind]} à signer`,
          body: `L’état des lieux ${KIND_LABELS[kind]} de la ${booking.vehicle.make} ${booking.vehicle.model} est prêt. Vérifiez les photos et les relevés, puis signez${kind === 'DEPARTURE' ? ' : la location démarrera' : ''}.`,
          link: renterInspectionLink(bookingId, kind),
        },
        tx,
      );
      return { version: updated.version, notificationIds: [notification.id] };
    });
    await this.afterCommit(result.notificationIds);
    await this.audit.record({
      action: 'inspection.submitted',
      actorId: user.id,
      targetType: 'booking',
      targetId: bookingId,
      ...context,
      metadata: { kind, version: result.version },
    });
    return this.state(user, bookingId, param);
  }

  async reopen(
    user: AuthenticatedUser,
    bookingId: string,
    param: InspectionKindParam,
    context: RequestContext,
  ) {
    const kind = kindOf(param);
    await this.editor(user, bookingId, kind);
    const notificationIds = await this.prisma.$transaction(async (tx) => {
      const booking = await this.lockBooking(tx, bookingId);
      const inspection = await this.submitted(tx, bookingId, kind);
      await tx.inspection.update({ where: { id: inspection.id }, data: { status: 'DRAFT' } });
      await tx.inspectionRemark.create({
        data: {
          inspectionId: inspection.id,
          kind: 'REOPENED',
          version: inspection.version,
          authorId: user.id,
        },
      });
      const notification = await this.notifications.record(
        {
          userId: booking.renterId,
          type: 'INSPECTION_TO_SIGN',
          title: `État des lieux ${KIND_LABELS[kind]} en correction`,
          body: `Le loueur corrige l’état des lieux ${KIND_LABELS[kind]} de la ${booking.vehicle.make} ${booking.vehicle.model}. Vous serez prévenu quand il sera de nouveau prêt à signer.`,
          link: renterInspectionLink(bookingId, kind),
        },
        tx,
      );
      return [notification.id];
    });
    await this.afterCommit(notificationIds);
    await this.audit.record({
      action: 'inspection.reopened',
      actorId: user.id,
      targetType: 'booking',
      targetId: bookingId,
      ...context,
      metadata: { kind },
    });
    return this.state(user, bookingId, param);
  }

  // Code SMS envoyé au numéro vérifié du locataire, qui signe sur le téléphone du loueur.
  async requestCode(
    user: AuthenticatedUser,
    bookingId: string,
    param: InspectionKindParam,
    context: RequestContext,
  ) {
    const kind = kindOf(param);
    const { booking } = await this.editor(user, bookingId, kind, { anyStatus: true });
    await this.submitted(this.prisma, bookingId, kind);
    const phone = this.renterPhone(booking);
    const { expiresAt } = await this.otp.request({
      channel: 'SMS',
      recipient: phone,
      purpose: 'INSPECTION_SIGNATURE',
      ipAddress: context.ipAddress,
      accountId: user.id,
    });
    return { message: `Code envoyé au locataire, au ${maskedPhone(phone)}.`, expiresAt };
  }

  async sign(
    user: AuthenticatedUser,
    bookingId: string,
    param: InspectionKindParam,
    input: SignInspection,
    context: RequestContext,
  ) {
    const kind = kindOf(param);
    const { booking, party } = await this.access(user.id, bookingId);
    let method: 'APP' | 'SMS_CODE' = 'APP';
    if (party !== 'RENTER') {
      await this.editor(user, bookingId, kind, { anyStatus: true });
      if (!input.code) throw new BadRequestException('code: code SMS du locataire obligatoire');
      await this.otp.verify({
        channel: 'SMS',
        recipient: this.renterPhone(booking),
        purpose: 'INSPECTION_SIGNATURE',
        code: input.code,
      });
      method = 'SMS_CODE';
    }
    if (kind !== 'DEPARTURE') throw new NotFoundException('État des lieux introuvable.');
    const now = new Date();
    const result = await this.prisma.$transaction(async (tx) => {
      const current = await this.lockBooking(tx, bookingId);
      const inspection = await this.submitted(tx, bookingId, kind);
      if (inspection.version !== input.version) {
        throw new ConflictException({
          message: 'L’état des lieux a été modifié depuis que vous l’avez ouvert : relisez-le.',
          code: INSPECTION_CHANGED,
        });
      }
      const problem = this.openProblem(kind, current, now);
      if (problem) throw new ConflictException({ message: problem, code: INSPECTION_CLOSED });
      await tx.inspection.update({
        where: { id: inspection.id },
        data: {
          status: 'SIGNED',
          answeredAt: now,
          answerMethod: method,
          renterComment: input.comment ?? null,
        },
      });
      await tx.booking.update({
        where: { id: bookingId },
        data: { status: 'IN_PROGRESS', startedAt: now },
      });
      await tx.bookingEvent.create({
        data: { bookingId, actorId: user.id, fromStatus: 'CONFIRMED', toStatus: 'IN_PROGRESS' },
      });
      // Départ confirmé des deux côtés : le versement au loueur part (CU-PAI-03).
      const payout = await this.payouts.departurePayout(tx, current);
      const vehicle = `${current.vehicle.make} ${current.vehicle.model}`;
      const dates = period(current);
      const managers = await bookingManagers(tx, current);
      const notifications = await Promise.all([
        this.notifications.record(
          {
            userId: current.renterId,
            type: 'RENTAL_STARTED',
            title: 'Bonne route !',
            body: `L’état des lieux de départ de la ${vehicle} est signé : la location ${dates} a commencé. Il servira de référence au retour.`,
            link: renterInspectionLink(bookingId, kind),
          },
          tx,
        ),
        ...managers.map((userId) =>
          this.notifications.record(
            {
              userId,
              type: 'RENTAL_STARTED',
              title: 'Location démarrée',
              body: `${shortName(current.renter)} a signé l’état des lieux de départ de la ${vehicle} : la location ${dates} a commencé.${payout.amounts.amount > 0 ? ` Votre versement de ${formatFcfa(payout.amounts.amount)} est en route.` : ''}`,
              link: managerInspectionLink(bookingId, kind),
            },
            tx,
          ),
        ),
      ]);
      return {
        version: inspection.version,
        payout,
        notificationIds: [...notifications.map(({ id }) => id), ...payout.notificationIds],
      };
    });
    await this.afterCommit(result.notificationIds);
    await this.transfers.schedule(result.payout.ids, result.payout.holdUntil);
    await this.audit.record({
      action: 'inspection.signed',
      actorId: user.id,
      targetType: 'booking',
      targetId: bookingId,
      ...context,
      metadata: { kind, version: result.version, method },
    });
    return this.state(user, bookingId, param);
  }

  async reportDifference(
    user: AuthenticatedUser,
    bookingId: string,
    param: InspectionKindParam,
    input: Difference,
    context: RequestContext,
  ) {
    const kind = kindOf(param);
    const { party } = await this.access(user.id, bookingId);
    if (party !== 'RENTER') throw new ForbiddenException('Réservé au locataire.');
    const notificationIds = await this.prisma.$transaction(async (tx) => {
      const booking = await this.lockBooking(tx, bookingId);
      const inspection = await this.submitted(tx, bookingId, kind);
      if (inspection.version !== input.version) {
        throw new ConflictException({
          message: 'L’état des lieux a été modifié depuis que vous l’avez ouvert : relisez-le.',
          code: INSPECTION_CHANGED,
        });
      }
      await tx.inspection.update({ where: { id: inspection.id }, data: { status: 'DRAFT' } });
      await tx.inspectionRemark.create({
        data: {
          inspectionId: inspection.id,
          kind: 'DIFFERENCE',
          version: inspection.version,
          authorId: user.id,
          text: input.comment,
        },
      });
      const recipients = new Set(await bookingManagers(tx, booking));
      if (booking.driverId) recipients.add(booking.driverId);
      const notifications = await Promise.all(
        [...recipients].map((userId) =>
          this.notifications.record(
            {
              userId,
              type: 'INSPECTION_DIFFERENCE',
              title: 'Différence signalée',
              body: `${shortName(booking.renter)} signale une différence sur l’état des lieux ${KIND_LABELS[kind]} de la ${booking.vehicle.make} ${booking.vehicle.model} : « ${input.comment} ». Corrigez-le, puis renvoyez-le.`,
              link:
                userId === booking.driverId
                  ? `/compte/missions/${bookingId}`
                  : managerInspectionLink(bookingId, kind),
            },
            tx,
          ),
        ),
      );
      return notifications.map(({ id }) => id);
    });
    await this.afterCommit(notificationIds);
    await this.audit.record({
      action: 'inspection.difference_reported',
      actorId: user.id,
      targetType: 'booking',
      targetId: bookingId,
      ...context,
      metadata: { kind },
    });
    return this.state(user, bookingId, param);
  }

  private async access(userId: string, bookingId: string) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: bookingForInspection,
    });
    const party = booking && (await bookingPartyOf(this.prisma, userId, booking));
    if (!booking || !party) throw new NotFoundException('Réservation introuvable.');
    return { booking, party };
  }

  // Loueur, gérant ou titulaire de l'agence (agence non suspendue), ou chauffeur affecté.
  private async editor(
    user: AuthenticatedUser,
    bookingId: string,
    kind: InspectionKind,
    { anyStatus = false }: { anyStatus?: boolean } = {},
  ): Promise<{ booking: BookingForInspection; party: BookingParty }> {
    const { booking, party } = await this.access(user.id, bookingId);
    if (party === 'RENTER') {
      throw new ForbiddenException('L’état des lieux est rempli par le loueur.');
    }
    if (party === 'MANAGER' && booking.agencyId) {
      await this.agencies.require(booking.agencyId, user.id, { mutation: true });
    }
    if (!anyStatus) {
      const problem = this.openProblem(kind, booking, new Date());
      if (problem) throw new ConflictException({ message: problem, code: INSPECTION_CLOSED });
    }
    return { booking, party };
  }

  private openProblem(
    kind: InspectionKind,
    booking: { status: string; startsOn: Date; endsOn: Date },
    now: Date,
  ): string | null {
    if (kind === 'DEPARTURE') {
      if (booking.status === 'IN_PROGRESS' || booking.status === 'COMPLETED') {
        return 'L’état des lieux de départ est déjà signé.';
      }
      if (booking.status !== 'CONFIRMED')
        return 'La réservation n’est pas payée ou n’est plus active.';
      const window = departureWindow(booking, this.settings);
      if (now < window.opensAt) {
        return `L’état des lieux de départ s’ouvre le ${dateTime.format(window.opensAt)}.`;
      }
      if (now >= window.closesAt) return 'La période de location est passée.';
      return null;
    }
    return 'L’état des lieux de retour n’est pas encore disponible.';
  }

  private async draft(booking: BookingForInspection, kind: InspectionKind) {
    const inspection = await this.prisma.inspection.upsert({
      where: { bookingId_kind: { bookingId: booking.id, kind } },
      create: { bookingId: booking.id, kind, depositAmount: booking.depositAmount },
      update: {},
    });
    if (inspection.status !== 'DRAFT') throw this.notDraft();
    return inspection;
  }

  private notDraft() {
    return new ConflictException('L’état des lieux est envoyé : rouvrez-le pour le corriger.');
  }

  private async lockDraft(tx: Prisma.TransactionClient, inspectionId: string) {
    const [row] = await tx.$queryRaw<{ status: string }[]>`
      SELECT status::text AS status FROM inspections WHERE id = ${inspectionId}::uuid FOR UPDATE`;
    if (row?.status !== 'DRAFT') throw this.notDraft();
  }

  private async lockBooking(tx: Prisma.TransactionClient, bookingId: string) {
    await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR UPDATE`;
    return tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      include: bookingForInspection,
    });
  }

  private async submitted(
    tx: Pick<Prisma.TransactionClient, 'inspection'>,
    bookingId: string,
    kind: InspectionKind,
  ) {
    const inspection = await tx.inspection.findUnique({
      where: { bookingId_kind: { bookingId, kind } },
    });
    if (inspection?.status !== 'SUBMITTED') {
      throw new ConflictException('Aucun état des lieux n’attend la signature du locataire.');
    }
    return inspection;
  }

  private renterPhone(booking: BookingForInspection): string {
    if (!booking.renter.phoneVerifiedAt || !booking.renter.phone) {
      throw new ConflictException({
        message: 'Le locataire n’a pas de numéro vérifié : il doit signer depuis son compte.',
        code: PHONE_NOT_VERIFIED,
      });
    }
    return booking.renter.phone;
  }

  private async afterCommit(notificationIds: string[]) {
    await Promise.all(notificationIds.map((id) => this.notifications.scheduleEmail(id)));
  }

  private async removeObject(key: string) {
    await this.storage
      .delete(key)
      .catch((error: Error) => this.logger.error(`Photo ${key} non supprimée : ${error.message}`));
  }

  private async toView(inspection: InspectionRow) {
    const file = async (row: InspectionRow['files'][number]) => ({
      id: row.id,
      kind: row.kind,
      contentType: row.contentType,
      url: await this.storage.signedUrl(row.storageKey, FILE_POLICY.signedUrlSeconds),
      takenAt: row.createdAt.toISOString(),
    });
    const name = (person: { firstName: string; lastName: string } | null) =>
      person ? shortName(person) : null;
    return {
      id: inspection.id,
      kind: inspection.kind,
      status: inspection.status,
      version: inspection.version,
      odometerKm: inspection.odometerKm,
      fuelLevel: inspection.fuelLevel,
      cleanliness: inspection.cleanliness,
      equipment: inspection.equipment,
      notes: inspection.notes,
      photos: await Promise.all(inspection.files.filter((row) => row.kind !== 'DAMAGE').map(file)),
      damages: await Promise.all(
        inspection.damages.map(async (damage) => ({
          id: damage.id,
          area: damage.area,
          description: damage.description,
          photos: await Promise.all(damage.files.map(file)),
        })),
      ),
      missing: missingViews(inspection.files.map((row) => row.kind)),
      submittedAt: inspection.submittedAt?.toISOString() ?? null,
      submittedBy: name(inspection.submittedBy),
      answeredAt: inspection.answeredAt?.toISOString() ?? null,
      answerMethod: inspection.answerMethod,
      renterComment: inspection.renterComment,
      remarks: inspection.remarks.map((remark) => ({
        kind: remark.kind,
        version: remark.version,
        text: remark.text,
        author: name(remark.author),
        createdAt: remark.createdAt.toISOString(),
      })),
    };
  }
}
