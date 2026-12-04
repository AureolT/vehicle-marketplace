import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { PasswordService } from '../auth/password.service.js';
import { type RequestContext, SessionService } from '../auth/session.service.js';
import { AccountClosureService } from '../bookings/account-closure.service.js';
import { ACCOUNT_DELETION_BLOCKED } from '../common/http/error-codes.js';
import { FileStorage } from '../files/file-storage.js';
import type { Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { OtpService } from '../otp/otp.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RateLimiter } from '../redis/rate-limiter.service.js';
import { DataExportService } from './data-export.service.js';

export const ACCOUNT_DELETION_POLICY = {
  // Délai avant l'effacement : l'opératrice peut encore annuler la suppression.
  erasureDays: 30,
  maxPasswordFailures: 5,
  passwordWindowSeconds: 15 * 60,
} as const;

export const ERASED_NAME = 'Ancien membre';
const DAY_MS = 24 * 3600 * 1000;
const UPCOMING_BOOKINGS = ['ACCEPTED', 'CONFIRMED', 'IN_PROGRESS'] as const;
const OPEN_TRANSFERS = ['WAITING', 'READY', 'SENT', 'ACTION_REQUIRED'] as const;
const PERSONAL_FILES = ['IDENTITY_DOCUMENT', 'SELFIE', 'DRIVER_LICENSE'] as const;

export type DeletionBlockerCode =
  'BOOKINGS' | 'MISSIONS' | 'DISPUTES' | 'TRANSFERS' | 'DEBT' | 'AGENCY_MEMBERS';

const BLOCKER_MESSAGES: Record<DeletionBlockerCode, string> = {
  BOOKINGS: 'une réservation acceptée, à venir ou en cours',
  MISSIONS: 'une mission de chauffeur à venir ou en cours',
  DISPUTES: 'un litige ouvert',
  TRANSFERS: 'un remboursement ou un versement pas encore reçu',
  DEBT: 'un montant dû à Dohoun après un litige',
  AGENCY_MEMBERS:
    'une agence dont vous êtes titulaire et qui a d’autres membres : transférez d’abord la titularité',
};

export interface DeletionBlocker {
  code: DeletionBlockerCode;
  message: string;
}

// Numéro d'un compte effacé, dans ses pièces comptables : indicatif et 2 derniers chiffres
// (+229••••••••42), format accepté par les contraintes de la base.
export const maskPhone = (phone: string | null) =>
  phone && phone.length > 6
    ? `${phone.slice(0, 4)}${'•'.repeat(phone.length - 6)}${phone.slice(-2)}`
    : phone;

// Suppression du compte (CU-DON-01) : demandée par le compte (mot de passe ou code e-mail) ou par
// l'opératrice, refusée tant qu'une location, un litige ou de l'argent est en cours. Le compte passe
// « supprimé » aussitôt ; ses données personnelles sont effacées 30 jours plus tard (`eraseDue`).
@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly rateLimiter: RateLimiter,
    private readonly otp: OtpService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly closure: AccountClosureService,
    private readonly exports: DataExportService,
    private readonly storage: FileStorage,
  ) {}

  async assertExists(userId: string): Promise<void> {
    const found = await this.prisma.user.count({ where: { id: userId } });
    if (!found) throw new NotFoundException('Utilisateur introuvable.');
  }

  // Agences dont le compte est le seul membre : elles partent avec lui.
  private async soleAgencies(userId: string) {
    const owned = await this.prisma.agencyMember.findMany({
      where: { userId, role: 'OWNER' },
      select: {
        agencyId: true,
        agency: { select: { members: { select: { userId: true } } } },
      },
    });
    const sole: string[] = [];
    let shared = false;
    for (const { agencyId, agency } of owned) {
      if (agency.members.every((member) => member.userId === userId)) sole.push(agencyId);
      else shared = true;
    }
    return { sole, shared };
  }

  async blockers(userId: string): Promise<DeletionBlocker[]> {
    const { sole, shared } = await this.soleAgencies(userId);
    const asParty: Prisma.BookingWhereInput = {
      OR: [
        { renterId: userId },
        { ownerUserId: userId },
        ...(sole.length > 0 ? [{ agencyId: { in: sole } }] : []),
      ],
    };
    const beneficiaries: Prisma.LedgerEntryWhereInput[] = [
      { ownerUserId: userId },
      ...(sole.length > 0 ? [{ agencyId: { in: sole } }] : []),
    ];
    const [bookings, missions, disputes, transfers, debts] = await Promise.all([
      this.prisma.booking.count({ where: { ...asParty, status: { in: [...UPCOMING_BOOKINGS] } } }),
      this.prisma.booking.count({
        where: { driverId: userId, status: { in: ['CONFIRMED', 'IN_PROGRESS'] } },
      }),
      this.prisma.dispute.count({
        where: { status: { in: ['OPEN', 'IN_REVIEW'] }, booking: asParty },
      }),
      this.prisma.transfer.count({
        where: {
          status: { in: [...OPEN_TRANSFERS] },
          OR: [
            { renterId: userId },
            { ownerUserId: userId },
            ...(sole.length > 0 ? [{ agencyId: { in: sole } }] : []),
          ],
        },
      }),
      this.prisma.ledgerEntry.groupBy({
        by: ['type'],
        where: { OR: beneficiaries, type: { in: ['DEBT', 'DEBT_SETTLED'] } },
        _sum: { amount: true },
      }),
    ]);
    const total = (type: string) => debts.find((row) => row.type === type)?._sum.amount ?? 0;
    const codes: DeletionBlockerCode[] = [];
    if (bookings > 0) codes.push('BOOKINGS');
    if (missions > 0) codes.push('MISSIONS');
    if (disputes > 0) codes.push('DISPUTES');
    if (transfers > 0) codes.push('TRANSFERS');
    if (total('DEBT') > total('DEBT_SETTLED')) codes.push('DEBT');
    if (shared) codes.push('AGENCY_MEMBERS');
    return codes.map((code) => ({ code, message: BLOCKER_MESSAGES[code] }));
  }

  async status(userId: string) {
    const [user, blockers] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: { passwordHash: true },
      }),
      this.blockers(userId),
    ]);
    return {
      allowed: blockers.length === 0,
      blockers,
      confirmation: user.passwordHash ? ('PASSWORD' as const) : ('EMAIL_CODE' as const),
      erasureDays: ACCOUNT_DELETION_POLICY.erasureDays,
    };
  }

  private async assertAllowed(userId: string) {
    const blockers = await this.blockers(userId);
    if (blockers.length > 0) {
      throw new ConflictException({
        message: `Votre compte ne peut pas encore être supprimé : ${blockers.map((blocker) => blocker.message).join(' ; ')}.`,
        code: ACCOUNT_DELETION_BLOCKED,
      });
    }
  }

  // Compte sans mot de passe (Google) : la suppression se confirme par un code envoyé par e-mail.
  async requestCode(userId: string, context: RequestContext) {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, passwordHash: true },
    });
    if (user.passwordHash) {
      throw new BadRequestException('Confirmez la suppression avec votre mot de passe.');
    }
    await this.assertAllowed(userId);
    await this.otp.request({
      channel: 'EMAIL',
      recipient: user.email,
      purpose: 'ACCOUNT_DELETION',
      ipAddress: context.ipAddress,
      accountId: userId,
    });
    return { message: `Code envoyé à ${user.email}.` };
  }

  async request(
    userId: string,
    input: { password?: string; code?: string },
    context: RequestContext,
  ): Promise<{ erasureAfter: Date }> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, passwordHash: true, status: true },
    });
    if (user.status !== 'ACTIVE') throw new ConflictException('Ce compte n’est pas actif.');
    await this.assertAllowed(userId);
    if (user.passwordHash) {
      await this.checkPassword(userId, user.passwordHash, input.password);
    } else {
      if (!input.code) throw new BadRequestException('Saisissez le code reçu par e-mail.');
      await this.otp.verify({
        channel: 'EMAIL',
        recipient: user.email,
        purpose: 'ACCOUNT_DELETION',
        code: input.code,
      });
    }
    return this.close(userId, { actorId: userId, reason: null }, context);
  }

  // Demande reçue hors de l'application (CU-DON-01, variante B) : identité vérifiée par l'opératrice.
  async requestByOperator(
    operatorId: string,
    userId: string,
    reason: string,
    context: RequestContext,
  ): Promise<{ erasureAfter: Date }> {
    if (operatorId === userId) {
      throw new ConflictException('Supprimez votre propre compte depuis « Mes données ».');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { status: true },
    });
    if (!user) throw new NotFoundException('Utilisateur introuvable.');
    if (user.status === 'DELETED') throw new ConflictException('Ce compte est déjà supprimé.');
    await this.assertAllowed(userId);
    return this.close(userId, { actorId: operatorId, reason }, context);
  }

  private async checkPassword(userId: string, passwordHash: string, password?: string) {
    const key = `account-deletion:${userId}`;
    const { allowed, retryAfterSeconds } = await this.rateLimiter.isExhausted(
      key,
      ACCOUNT_DELETION_POLICY.maxPasswordFailures,
    );
    if (!allowed) {
      throw new HttpException(
        `Trop de tentatives. Réessayez dans ${Math.ceil(retryAfterSeconds / 60)} min.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (password === undefined || !(await this.passwords.verify(passwordHash, password))) {
      await this.rateLimiter.consume(
        key,
        ACCOUNT_DELETION_POLICY.maxPasswordFailures,
        ACCOUNT_DELETION_POLICY.passwordWindowSeconds,
      );
      throw new BadRequestException('Mot de passe incorrect.');
    }
  }

  private async close(
    userId: string,
    { actorId, reason }: { actorId: string; reason: string | null },
    context: RequestContext,
    now = new Date(),
  ): Promise<{ erasureAfter: Date }> {
    const { sole } = await this.soleAgencies(userId);
    const erasureAfter = new Date(now.getTime() + ACCOUNT_DELETION_POLICY.erasureDays * DAY_MS);
    const outcome = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.user.updateMany({
        where: { id: userId, status: { not: 'DELETED' } },
        data: { status: 'DELETED', deletionRequestedAt: now },
      });
      if (count === 0) throw new ConflictException('Ce compte est déjà supprimé.');
      // Les annonces du particulier disparaissent avec le compte ; celles de ses agences sont archivées.
      const archived =
        sole.length > 0
          ? await tx.vehicle.updateMany({
              where: { agencyId: { in: sole }, status: { not: 'ARCHIVED' } },
              data: { status: 'ARCHIVED' },
            })
          : { count: 0 };
      const declined = await this.closure.declineReceived(tx, {
        userId,
        agencyIds: sole,
        actorId,
        now,
      });
      const notification = await this.notifications.record(
        {
          userId,
          type: 'ACCOUNT_DELETION_REQUESTED',
          title: 'Suppression de votre compte',
          body: `Votre compte Dohoun est supprimé : la connexion n’est plus possible. Vos données personnelles seront effacées le ${erasureAfter.toLocaleDateString('fr-FR', { timeZone: 'Africa/Porto-Novo', dateStyle: 'long' })} ; les pièces comptables (réservations, paiements, contrats) sont conservées 10 ans sous forme anonymisée. Si ce n’est pas vous, ou pour annuler d’ici là, répondez à cet e-mail.`,
        },
        tx,
      );
      return {
        archivedVehicles: archived.count,
        notificationIds: [notification.id, ...declined.map((row) => row.notificationId)],
        declined: declined.length,
      };
    });
    const revokedSessions = await this.sessions.revokeAllForUser(userId);
    const withdrawn = await this.closure.withdrawSent(
      userId,
      { actorId, comment: 'Compte supprimé' },
      context,
    );
    await Promise.all(outcome.notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.audit.record({
      action: actorId === userId ? 'account.deletion.requested' : 'admin.user.deletion.requested',
      actorId,
      targetType: 'user',
      targetId: userId,
      ...context,
      metadata: {
        ...(reason ? { reason } : {}),
        revokedSessions,
        declinedRequests: outcome.declined,
        withdrawnRequests: withdrawn,
        archivedAgencyVehicles: outcome.archivedVehicles,
      },
    });
    return { erasureAfter };
  }

  // Changement d'avis (variante A) : l'opératrice rétablit le compte tant qu'il n'est pas effacé.
  async cancel(operatorId: string, userId: string, context: RequestContext): Promise<void> {
    const { count } = await this.prisma.user.updateMany({
      where: { id: userId, status: 'DELETED', erasedAt: null },
      data: { status: 'ACTIVE', deletionRequestedAt: null },
    });
    if (count === 0) {
      const exists = await this.prisma.user.count({ where: { id: userId } });
      if (!exists) throw new NotFoundException('Utilisateur introuvable.');
      throw new ConflictException('Aucune suppression à annuler : compte actif ou déjà effacé.');
    }
    await this.notifications.notify({
      userId,
      type: 'ACCOUNT_DELETION_CANCELLED',
      title: 'Suppression annulée',
      body: 'La suppression de votre compte Dohoun est annulée : vous pouvez de nouveau vous connecter. Les annonces archivées d’une agence sont à republier.',
      link: '/connexion',
    });
    await this.audit.record({
      action: 'admin.user.deletion.cancelled',
      actorId: operatorId,
      targetType: 'user',
      targetId: userId,
      ...context,
    });
  }

  // Comptes supprimés depuis plus de 30 jours : effacement (balayage quotidien).
  async eraseDue(now = new Date()): Promise<number> {
    const due = await this.prisma.user.findMany({
      where: {
        status: 'DELETED',
        erasedAt: null,
        deletionRequestedAt: {
          lte: new Date(now.getTime() - ACCOUNT_DELETION_POLICY.erasureDays * DAY_MS),
        },
      },
      select: { id: true },
      take: 100,
    });
    let erased = 0;
    for (const { id } of due) {
      try {
        await this.erase(id, now);
        erased++;
      } catch (error) {
        this.logger.error(`Compte ${id} non effacé : ${(error as Error).message}`);
      }
    }
    return erased;
  }

  // Effacement : données d'identité, fichiers personnels, sessions et moyens de contact supprimés ;
  // pièces comptables (réservations, paiements, virements, contrats) gardées, rattachées au compte
  // anonymisé. Avis et messages restent, signés « Ancien membre ».
  async erase(userId: string, now = new Date()): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { email: true, phone: true, status: true, erasedAt: true },
    });
    if (user.status !== 'DELETED' || user.erasedAt) return;
    await this.exports.removeAll(userId);

    // Pièces d'identité et permis, et documents des véhicules du particulier (archivés).
    const requests = await this.prisma.verificationRequest.findMany({
      where: {
        applicantId: userId,
        OR: [
          { kind: { in: ['IDENTITY', 'DRIVER_LICENSE'] } },
          { kind: 'VEHICLE', vehicle: { ownerUserId: userId } },
        ],
      },
      select: { id: true },
    });
    await this.prisma.verificationRequest.deleteMany({
      where: { id: { in: requests.map((request) => request.id) } },
    });
    const files = await this.prisma.storedFile.findMany({
      where: {
        ownerId: userId,
        verificationDocuments: { none: {} },
        OR: [{ purpose: { in: [...PERSONAL_FILES] } }, { purpose: 'VEHICLE_DOCUMENT' }],
      },
      select: { id: true, storageKey: true },
    });
    for (const file of files) await this.storage.delete(file.storageKey);
    await this.prisma.storedFile.deleteMany({
      where: { id: { in: files.map((file) => file.id) } },
    });

    const photos = await this.prisma.vehiclePhoto.findMany({
      where: { vehicle: { ownerUserId: userId } },
      select: { id: true, storageKey: true, thumbnailStorageKey: true },
    });
    for (const photo of photos) {
      await this.storage.delete(photo.storageKey);
      if (photo.thumbnailStorageKey) await this.storage.delete(photo.thumbnailStorageKey);
    }

    const contacts = [user.email, ...(user.phone ? [user.phone] : [])];
    await this.prisma.$transaction(async (tx) => {
      await tx.vehiclePhoto.deleteMany({ where: { id: { in: photos.map((photo) => photo.id) } } });
      await tx.vehicle.updateMany({
        where: { ownerUserId: userId, status: { not: 'ARCHIVED' } },
        data: { status: 'ARCHIVED' },
      });
      await tx.session.deleteMany({ where: { userId } });
      await tx.authIdentity.deleteMany({ where: { userId } });
      await tx.userRole.deleteMany({ where: { userId } });
      await tx.agencyMember.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.emailOptOut.deleteMany({ where: { userId } });
      await tx.otpChallenge.deleteMany({ where: { recipient: { in: contacts } } });
      if (user.phone) {
        await tx.agencyInvitation.deleteMany({ where: { phone: user.phone, acceptedAt: null } });
      }
      for (const account of await tx.payoutAccount.findMany({
        where: { ownerUserId: userId },
        select: { id: true, phone: true },
      })) {
        await tx.payoutAccount.update({
          where: { id: account.id },
          data: { holderName: ERASED_NAME, phone: maskPhone(account.phone)! },
        });
      }
      for (const payment of await tx.payment.findMany({
        where: { renterId: userId, phone: { not: null } },
        select: { id: true, phone: true },
      })) {
        await tx.payment.update({
          where: { id: payment.id },
          data: { phone: maskPhone(payment.phone) },
        });
      }
      for (const transfer of await tx.transfer.findMany({
        where: { OR: [{ renterId: userId }, { ownerUserId: userId }], phone: { not: null } },
        select: { id: true, phone: true },
      })) {
        await tx.transfer.update({
          where: { id: transfer.id },
          data: { phone: maskPhone(transfer.phone) },
        });
      }
      await tx.booking.updateMany({ where: { renterId: userId }, data: { message: null } });
      await tx.auditEvent.updateMany({
        where: { actorId: userId },
        data: { ipAddress: null, userAgent: null },
      });
      await tx.auditEvent.updateMany({
        where: { targetType: { in: ['email', 'phone'] }, targetId: { in: contacts } },
        data: { targetId: null },
      });
      await tx.user.update({
        where: { id: userId },
        data: {
          email: `ancien-membre-${userId}@supprime.invalid`,
          emailVerifiedAt: null,
          phone: null,
          phoneVerifiedAt: null,
          passwordHash: null,
          firstName: ERASED_NAME,
          lastName: '',
          suspensionReason: null,
          erasedAt: now,
        },
      });
    });
    await this.audit.record({
      action: 'account.erased',
      targetType: 'user',
      targetId: userId,
      metadata: { files: files.length, vehiclePhotos: photos.length },
    });
  }
}
