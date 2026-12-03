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
  type OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AgencyAccess } from '../agencies/agency-access.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import { bookingManagers, formatFcfa, period, shortName } from '../bookings/booking-messages.js';
import { DISPUTE_ALREADY_OPEN, DISPUTE_CLOSED } from '../common/http/error-codes.js';
import type { Env } from '../config/env.schema.js';
import { bookingPartyOf } from '../contracts/booking-party.js';
import { FileStorage } from '../files/file-storage.js';
import { detectContentType } from '../files/file-type.js';
import type { UploadedBinary } from '../files/files.service.js';
import type { DisputeAuthor, NotificationType, Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PaymentJobs } from '../payments/payment-jobs.js';
import { PayoutsService } from '../payments/payouts.service.js';
import { TransfersService } from '../payments/transfers.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RateLimiter } from '../redis/rate-limiter.service.js';
import {
  DISPUTE_POLICY,
  type DisputeSettings,
  disputeDeadlines,
  newDisputeReference,
  openableReasons,
  REASON_LABELS,
} from './dispute-rules.js';
import {
  canWithdraw,
  depositHeld,
  disputeInclude,
  type DisputeRow,
  type DisputeViewer,
  isOpen,
  laterOf,
  lockBookingRow,
  lockDisputeRow,
  managerDisputeLink,
  OPEN_STATUSES,
  renterDisputeLink,
  toDisputeView,
} from './dispute-views.js';
import type { DisputeMessageInput, OpenDispute } from './disputes.schemas.js';

const bookingInclude = {
  vehicle: { select: { make: true, model: true } },
  renter: { select: { firstName: true, lastName: true, phone: true, phoneVerifiedAt: true } },
} satisfies Prisma.BookingInclude;

type DisputeBooking = Prisma.BookingGetPayload<{ include: typeof bookingInclude }>;

export function disputeSettings(config: ConfigService<Env, true>): DisputeSettings {
  return {
    windowDays: config.get('DISPUTE_WINDOW_DAYS', { infer: true }),
    responseHours: config.get('DISPUTE_RESPONSE_HOURS', { infer: true }),
    decisionDays: config.get('DISPUTE_DECISION_DAYS', { infer: true }),
  };
}

// Ce que le retour de la location change à un litige (ReturnSettlementService).
export interface ReturnEffect {
  // Litige du loueur : la caution attend la décision en entier.
  holdDeposit: boolean;
  reference: string | null;
}

// Litiges côté parties (CU-LIT-01) : ouvrir, échanger, retirer ; la contestation d'une retenue ouvre
// un litige d'elle-même. La décision de l'opératrice est dans DisputeDecisionsService.
@Injectable()
export class DisputesService implements OnModuleInit {
  private readonly logger = new Logger(DisputesService.name);
  readonly settings: DisputeSettings;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly rateLimiter: RateLimiter,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly payouts: PayoutsService,
    private readonly transfers: TransfersService,
    private readonly jobs: PaymentJobs,
    private readonly agencies: AgencyAccess,
    config: ConfigService<Env, true>,
  ) {
    this.settings = disputeSettings(config);
  }

  onModuleInit(): void {
    this.jobs.handle('sweep', async () => {
      await this.sweep();
    });
  }

  // Sans réponse de l'autre partie dans le délai, le litige passe en analyse.
  async sweep(now = new Date()): Promise<number> {
    const { count } = await this.prisma.dispute.updateMany({
      where: { status: 'OPEN', respondBy: { lte: now } },
      data: { status: 'IN_REVIEW', reviewStartedAt: now },
    });
    return count;
  }

  async forBooking(user: AuthenticatedUser, bookingId: string) {
    const { booking, side } = await this.party(user.id, bookingId);
    const disputes = await this.prisma.dispute.findMany({
      where: { bookingId },
      orderBy: { createdAt: 'desc' },
      include: disputeInclude,
    });
    const open = disputes.some((dispute) => isOpen(dispute.status));
    const openable = open
      ? { reasons: [], refusal: 'Un litige est déjà ouvert sur cette réservation.' }
      : openableReasons(booking, side, this.settings, new Date());
    const viewer: DisputeViewer = { side, userId: user.id };
    return {
      canOpen: openable,
      disputes: await Promise.all(
        disputes.map((dispute) => toDisputeView(this.storage, dispute, viewer)),
      ),
    };
  }

  async open(
    user: AuthenticatedUser,
    bookingId: string,
    input: OpenDispute,
    files: UploadedBinary[],
    context: RequestContext,
  ) {
    const checked = this.checkFiles(files);
    const { side } = await this.party(user.id, bookingId, { mutation: true });
    await this.limit(user.id);
    const now = new Date();
    const stored = await this.store(`disputes/${bookingId}`, checked);
    let created: { id: string; notificationIds: string[]; held: number };
    try {
      created = await this.prisma.$transaction(async (tx) => {
        await lockBookingRow(tx, bookingId);
        const current = await tx.booking.findUniqueOrThrow({
          where: { id: bookingId },
          include: bookingInclude,
        });
        const { reasons, refusal } = openableReasons(current, side, this.settings, now);
        if (refusal) throw new ConflictException(refusal);
        if (!(reasons as string[]).includes(input.reason)) {
          throw new ConflictException(
            input.reason === 'RENTER_NO_SHOW'
              ? 'Seul le loueur signale un locataire absent, après l’heure du départ et avant sa signature.'
              : 'Avant le départ, seul un locataire absent se signale.',
          );
        }
        await this.ensureNoneOpen(tx, bookingId);
        const dispute = await tx.dispute.create({
          data: {
            reference: newDisputeReference(),
            bookingId,
            openedBy: side,
            openedById: user.id,
            reason: input.reason,
            description: input.description,
            ...disputeDeadlines(now, this.settings),
            messages: {
              create: {
                authorId: user.id,
                authorRole: side,
                body: input.description,
                files: { create: stored },
              },
            },
          },
        });
        const held = side === 'RENTER' ? await this.payouts.holdForDispute(tx, bookingId, now) : 0;
        const notificationIds = await this.notify(tx, current, side, {
          type: 'DISPUTE_OPENED',
          title: `Litige ${dispute.reference} ouvert`,
          body: (vehicle, dates, by) =>
            `${by} a ouvert un litige sur la location de la ${vehicle} ${dates} : « ${REASON_LABELS[input.reason]} ». Répondez avant le ${dateTime(dispute.respondBy)} ; Dohoun tranchera à partir des états des lieux, du contrat et des échanges.`,
          author: shortName(user),
        });
        return { id: dispute.id, notificationIds, held };
      });
    } catch (error) {
      await this.removeObjects(stored.map(({ storageKey }) => storageKey));
      throw error;
    }
    await this.afterCommit(created.notificationIds);
    await this.audit.record({
      action: 'dispute.opened',
      actorId: user.id,
      targetType: 'dispute',
      targetId: created.id,
      ...context,
      metadata: { bookingId, reason: input.reason, side, heldPayouts: created.held },
    });
    return this.view(created.id, { side, userId: user.id });
  }

  // Un message des parties ou de l'opératrice. La première réponse de l'autre partie met le litige
  // en analyse.
  async write(
    user: AuthenticatedUser,
    disputeId: string,
    input: DisputeMessageInput,
    files: UploadedBinary[],
  ) {
    const checked = this.checkFiles(files);
    const { dispute, viewer, booking } = await this.reader(user, disputeId, { mutation: true });
    if (!isOpen(dispute.status)) throw this.closed();
    await this.limit(user.id);
    const stored = await this.store(`disputes/${dispute.bookingId}`, checked);
    let notificationIds: string[];
    try {
      notificationIds = await this.prisma.$transaction(async (tx) => {
        await lockDisputeRow(tx, disputeId);
        const current = await tx.dispute.findUniqueOrThrow({ where: { id: disputeId } });
        if (!isOpen(current.status)) throw this.closed();
        const now = new Date();
        await tx.disputeMessage.create({
          data: {
            disputeId,
            authorId: user.id,
            authorRole: viewer.side as DisputeAuthor,
            body: input.body,
            files: { create: stored },
          },
        });
        if (
          viewer.side !== 'OPERATOR' &&
          viewer.side !== current.openedBy &&
          current.respondedAt === null
        ) {
          await tx.dispute.update({
            where: { id: disputeId },
            data: {
              respondedAt: now,
              ...(current.status === 'OPEN' ? { status: 'IN_REVIEW', reviewStartedAt: now } : {}),
            },
          });
        }
        return this.notify(tx, booking, viewer.side, {
          type: 'DISPUTE_MESSAGE',
          title: `Nouveau message · litige ${current.reference}`,
          body: (vehicle, dates, by) =>
            `${by} a écrit dans le litige sur la location de la ${vehicle} ${dates} : « ${excerpt(input.body)} »`,
          author: viewer.side === 'OPERATOR' ? 'Dohoun' : shortName(user),
        });
      });
    } catch (error) {
      await this.removeObjects(stored.map(({ storageKey }) => storageKey));
      throw error;
    }
    await this.afterCommit(notificationIds);
    return this.view(disputeId, viewer);
  }

  // Retrait par qui a ouvert le litige : les versements retenus repartent ; un retrait du locataire
  // accepte la retenue contestée ; un retrait du loueur rend la caution retenue selon l'état des lieux.
  async withdraw(user: AuthenticatedUser, disputeId: string, context: RequestContext) {
    const { dispute, viewer } = await this.reader(user, disputeId, { mutation: true });
    if (viewer.side === 'OPERATOR' || viewer.side !== dispute.openedBy) {
      throw new ForbiddenException('Seul qui a ouvert le litige peut le retirer.');
    }
    const result = await this.prisma.$transaction(async (tx) => {
      await lockBookingRow(tx, dispute.bookingId);
      await lockDisputeRow(tx, disputeId);
      const current = await tx.dispute.findUniqueOrThrow({
        where: { id: disputeId },
        include: disputeInclude,
      });
      if (!isOpen(current.status)) throw this.closed();
      if (!canWithdraw(current, viewer.side)) {
        throw new ConflictException(
          'Ce litige porte une retenue contestée par le locataire : Dohoun doit la trancher.',
        );
      }
      const now = new Date();
      await tx.dispute.update({
        where: { id: disputeId },
        data: { status: 'WITHDRAWN', withdrawnAt: now },
      });
      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: current.bookingId },
        include: bookingInclude,
      });
      const money = await this.settleWithdrawal(tx, current, booking);
      const released = await this.payouts.releaseHeld(tx, booking.id);
      const notificationIds = await this.notify(tx, booking, viewer.side, {
        type: 'DISPUTE_WITHDRAWN',
        title: `Litige ${current.reference} retiré`,
        body: (vehicle, dates, by) =>
          `${by} a retiré le litige sur la location de la ${vehicle} ${dates}.${current.contestedAmount > 0 ? ` La retenue de ${formatFcfa(current.contestedAmount)} est acceptée et versée au loueur.` : ''}`,
        author: shortName(user),
      });
      return {
        notificationIds: [
          ...notificationIds,
          ...money.notificationIds,
          ...released.notificationIds,
        ],
        refundIds: money.refundIds,
        payoutIds: [...money.payoutIds, ...released.ids],
        holdUntil: laterOf(money.holdUntil, released.holdUntil),
        money,
      };
    });
    await this.afterCommit(result.notificationIds);
    await this.transfers.schedule(result.refundIds);
    await this.transfers.schedule(result.payoutIds, result.holdUntil);
    await this.audit.record({
      action: 'dispute.withdrawn',
      actorId: user.id,
      targetType: 'dispute',
      targetId: disputeId,
      ...context,
      metadata: {
        side: viewer.side,
        retentionPaid: result.money.retentionPaid,
        depositReturned: result.money.depositReturned,
      },
    });
    return this.view(disputeId, viewer);
  }

  // Appelé par le règlement du retour, sous le verrou de la réservation et avant les virements de la
  // caution. Une retenue contestée ouvre un litige « Désaccord sur la caution », ou s'ajoute au litige
  // ouvert ; un litige du loueur fait attendre toute la caution.
  async onReturn(
    tx: Prisma.TransactionClient,
    booking: { id: string; renterId: string },
    input: { contested: boolean; retentionAmount: number; comment: string | null; now: Date },
  ): Promise<ReturnEffect> {
    const open = await tx.dispute.findFirst({
      where: { bookingId: booking.id, status: { in: [...OPEN_STATUSES] } },
    });
    if (!input.contested) {
      return { holdDeposit: open?.openedBy === 'OWNER', reference: open?.reference ?? null };
    }
    const body = `Je conteste la retenue de ${formatFcfa(input.retentionAmount)}${input.comment ? ` : « ${input.comment} »` : '.'}`;
    let reference: string;
    if (open) {
      await tx.dispute.update({
        where: { id: open.id },
        data: {
          contestedAmount: { increment: input.retentionAmount },
          messages: { create: { authorId: booking.renterId, authorRole: 'RENTER', body } },
        },
      });
      reference = open.reference;
    } else {
      const dispute = await tx.dispute.create({
        data: {
          reference: newDisputeReference(),
          bookingId: booking.id,
          openedBy: 'RENTER',
          openedById: booking.renterId,
          automatic: true,
          reason: 'DEPOSIT',
          description: body,
          contestedAmount: input.retentionAmount,
          ...disputeDeadlines(input.now, this.settings),
          messages: { create: { authorId: booking.renterId, authorRole: 'RENTER', body } },
        },
      });
      reference = dispute.reference;
    }
    await this.payouts.holdForDispute(tx, booking.id, input.now);
    return { holdDeposit: open?.openedBy === 'OWNER', reference };
  }

  async read(user: AuthenticatedUser, disputeId: string) {
    const { dispute, viewer } = await this.reader(user, disputeId);
    return toDisputeView(this.storage, dispute, viewer);
  }

  async view(disputeId: string, viewer: DisputeViewer) {
    const dispute = await this.prisma.dispute.findUniqueOrThrow({
      where: { id: disputeId },
      include: disputeInclude,
    });
    return toDisputeView(this.storage, dispute, viewer);
  }

  private async settleWithdrawal(
    tx: Prisma.TransactionClient,
    dispute: DisputeRow,
    booking: DisputeBooking,
  ) {
    const money = {
      refundIds: [] as string[],
      payoutIds: [] as string[],
      notificationIds: [] as string[],
      holdUntil: null as Date | null,
      retentionPaid: 0,
      depositReturned: 0,
    };
    if (booking.status !== 'COMPLETED') return money;
    const held = await depositHeld(tx, booking);
    if (held === 0) return money;
    let retention = 0;
    if (dispute.openedBy === 'RENTER') {
      retention = Math.min(dispute.contestedAmount, held);
    } else {
      const inspection = await tx.inspection.findUnique({
        where: { bookingId_kind: { bookingId: booking.id, kind: 'RETURN' } },
      });
      retention = inspection?.status === 'SIGNED' ? Math.min(inspection.retentionAmount, held) : 0;
    }
    const toRenter = dispute.openedBy === 'RENTER' ? 0 : held - retention;
    if (retention > 0) {
      const payout = await this.payouts.createPayout(tx, {
        booking,
        reason: 'DEPOSIT_RETENTION',
        grossAmount: retention,
        commissionAmount: 0,
      });
      money.payoutIds.push(...payout.ids);
      money.notificationIds.push(...payout.notificationIds);
      money.holdUntil = payout.holdUntil;
    }
    if (toRenter > 0) {
      const payment = await tx.payment.findFirst({
        where: { bookingId: booking.id, applied: true },
      });
      if (payment) {
        const refund = await this.transfers.createRefund(tx, {
          bookingId: booking.id,
          renterId: booking.renterId,
          renterPhone: booking.renter.phoneVerifiedAt ? booking.renter.phone : null,
          reason: 'DEPOSIT_RETURN',
          amount: toRenter,
          source: payment,
          key: `dispute:${dispute.id}`,
        });
        money.refundIds.push(...refund.ids);
      }
    }
    money.retentionPaid = retention;
    money.depositReturned = toRenter;
    return money;
  }

  // Parties de la réservation : le locataire, ou le propriétaire, le titulaire ou un gérant (404 sinon,
  // chauffeur compris).
  private async party(userId: string, bookingId: string, { mutation = false } = {}) {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: bookingInclude,
    });
    const party = booking && (await bookingPartyOf(this.prisma, userId, booking));
    if (!booking || (party !== 'RENTER' && party !== 'MANAGER')) {
      throw new NotFoundException('Réservation introuvable.');
    }
    if (party === 'MANAGER' && booking.agencyId) {
      await this.agencies.require(booking.agencyId, userId, { mutation });
    }
    return { booking, side: party === 'RENTER' ? ('RENTER' as const) : ('OWNER' as const) };
  }

  // Lecteur d'un litige : une partie de sa réservation, ou l'opératrice.
  private async reader(user: AuthenticatedUser, disputeId: string, { mutation = false } = {}) {
    const dispute = await this.prisma.dispute.findUnique({
      where: { id: disputeId },
      include: disputeInclude,
    });
    if (!dispute) throw new NotFoundException('Litige introuvable.');
    if (user.roles.includes('ADMIN')) {
      const booking = await this.prisma.booking.findUniqueOrThrow({
        where: { id: dispute.bookingId },
        include: bookingInclude,
      });
      const party = await bookingPartyOf(this.prisma, user.id, booking);
      if (party !== 'RENTER' && party !== 'MANAGER') {
        return { dispute, booking, viewer: { side: 'OPERATOR', userId: user.id } as DisputeViewer };
      }
    }
    const { booking, side } = await this.party(user.id, dispute.bookingId, { mutation }).catch(
      () => {
        throw new NotFoundException('Litige introuvable.');
      },
    );
    return { dispute, booking, viewer: { side, userId: user.id } as DisputeViewer };
  }

  private async ensureNoneOpen(tx: Prisma.TransactionClient, bookingId: string) {
    const open = await tx.dispute.findFirst({
      where: { bookingId, status: { in: [...OPEN_STATUSES] } },
      select: { id: true, reference: true },
    });
    if (open) {
      throw new ConflictException({
        message: `Le litige ${open.reference} est déjà ouvert sur cette réservation.`,
        code: DISPUTE_ALREADY_OPEN,
      });
    }
  }

  // Prévient les autres participants : le locataire, et le propriétaire ou le titulaire et les gérants.
  private async notify(
    tx: Prisma.TransactionClient,
    booking: DisputeBooking,
    authorSide: DisputeViewer['side'],
    message: {
      type: NotificationType;
      title: string;
      body: (vehicle: string, dates: string, by: string) => string;
      author: string;
    },
  ): Promise<string[]> {
    const vehicle = `${booking.vehicle.make} ${booking.vehicle.model}`;
    const body = message.body(vehicle, period(booking), message.author);
    const ids: string[] = [];
    if (authorSide !== 'RENTER') {
      const notification = await this.notifications.record(
        {
          userId: booking.renterId,
          type: message.type,
          title: message.title,
          body,
          link: renterDisputeLink(booking.id),
        },
        tx,
      );
      ids.push(notification.id);
    }
    if (authorSide !== 'OWNER') {
      for (const userId of await bookingManagers(tx, booking)) {
        const notification = await this.notifications.record(
          {
            userId,
            type: message.type,
            title: message.title,
            body,
            link: managerDisputeLink(booking.id),
          },
          tx,
        );
        ids.push(notification.id);
      }
    }
    return ids;
  }

  private checkFiles(files: UploadedBinary[]) {
    if (files.length > DISPUTE_POLICY.maxFiles) {
      throw new BadRequestException(`files: ${DISPUTE_POLICY.maxFiles} fichiers au plus`);
    }
    return files.map((file) => {
      const contentType = file.size > 0 ? detectContentType(file.buffer) : null;
      if (!contentType) {
        throw new BadRequestException('files: formats acceptés : JPEG, PNG, WebP ou PDF');
      }
      return { file, contentType };
    });
  }

  private async store(prefix: string, files: { file: UploadedBinary; contentType: string }[]) {
    const stored: {
      contentType: string;
      size: number;
      sha256: string;
      storageKey: string;
    }[] = [];
    try {
      for (const { file, contentType } of files) {
        const storageKey = `${prefix}/${randomUUID()}`;
        await this.storage.put(storageKey, file.buffer, contentType);
        stored.push({
          contentType,
          size: file.size,
          sha256: createHash('sha256').update(file.buffer).digest('hex'),
          storageKey,
        });
      }
    } catch (error) {
      await this.removeObjects(stored.map(({ storageKey }) => storageKey));
      throw error;
    }
    return stored;
  }

  private async removeObjects(keys: string[]) {
    await Promise.all(
      keys.map((key) =>
        this.storage
          .delete(key)
          .catch((error: Error) =>
            this.logger.error(`Fichier ${key} non supprimé : ${error.message}`),
          ),
      ),
    );
  }

  private async limit(userId: string) {
    const { allowed, retryAfterSeconds } = await this.rateLimiter.consume(
      `disputes:user:${userId}`,
      DISPUTE_POLICY.messagesPerHour,
      3600,
    );
    if (!allowed) {
      throw new HttpException(
        `Trop de messages envoyés. Réessayez dans ${Math.ceil(retryAfterSeconds / 60)} min.`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  private closed() {
    return new ConflictException({ message: 'Ce litige est clos.', code: DISPUTE_CLOSED });
  }

  private async afterCommit(notificationIds: string[]) {
    await Promise.all(notificationIds.map((id) => this.notifications.scheduleEmail(id)));
  }
}

const dateTimeFormat = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Africa/Porto-Novo',
});
const dateTime = (date: Date) => dateTimeFormat.format(date).replace(':', ' h ');
const excerpt = (text: string) => (text.length > 160 ? `${text.slice(0, 157)}…` : text);
