import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Redis } from 'ioredis';
import { AuditService } from '../audit/audit.service.js';
import type { AuthenticatedUser, RequestContext } from '../auth/session.service.js';
import { bookingManagers, formatFcfa, period, shortName } from '../bookings/booking-messages.js';
import { commissionOf } from '../bookings/booking-rules.js';
import {
  PAYMENT_DEADLINE_PASSED,
  PAYMENT_METHOD_UNAVAILABLE,
  PAYMENT_NOT_PAYABLE,
  PAYMENT_PHONE_REFUSED,
  PAYMENT_PROVIDER_UNAVAILABLE,
} from '../common/http/error-codes.js';
import type { Env } from '../config/env.schema.js';
import { ContractsService } from '../contracts/contracts.service.js';
import { type Payment, Prisma } from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { REDIS } from '../redis/redis.constants.js';
import { maskedPhone } from './payment-labels.js';
import { PaymentJobs } from './payment-jobs.js';
import {
  type PaymentStatusResult,
  PaymentProvider,
  PaymentProviderError,
  type ProviderResult,
} from './payment-provider.js';
import {
  paymentAmounts,
  paymentSettings,
  type PaymentSettings,
  payoutAmounts,
  unexpectedAmount,
} from './payment-rules.js';
import type { StartPayment } from './payments.schemas.js';
import { TransfersService } from './transfers.service.js';

// Vérifications de l'état d'un paiement en attente : de plus en plus espacées, puis abandon au bout
// d'environ 70 minutes (la page de carte de FeexPay vit 60 minutes). Un succès annoncé plus tard par
// l'agrégateur est encore pris en compte (remboursé si la réservation n'attend plus de paiement).
export const PAYMENT_CHECK_DELAYS_MS = [15_000, 30_000, 60_000, 120_000, 300_000, 600_000];
const PAYMENT_CHECK_EVERY_MS = 600_000;
export const PAYMENT_ABANDON_AFTER_MS = 70 * 60_000;
// Le navigateur interroge l'état toutes les quelques secondes : l'agrégateur au plus toutes les 5 s.
const LIVE_CHECK_SECONDS = 5;
const SWEEP_BATCH = 100;

// Carte : FeexPay ajoute 3,5 % (zone UEMOA) à 3,9 % (autres zones) au montant demandé (FEEXPAY.md).
export const CARD_FEE_RATE_BPS = { min: 350, max: 390 } as const;

const FAILURE_MESSAGES: [RegExp, string][] = [
  [
    /BALANCE|LIMIT|FUNDS|INSUFFICIENT/i,
    'Solde insuffisant ou plafond atteint sur le compte qui paie.',
  ],
  [/CARD|3DS|SECURE/i, 'La carte a été refusée par la banque.'],
  [
    /DECLIN|REFUS|REJECT|NOT_ALLOWED|PAYER_NOT_FOUND/i,
    'Le paiement a été refusé sur le téléphone ou par l’opérateur.',
  ],
  [/TIMEOUT|EXPIRED|ABANDON/i, 'Le délai de confirmation est dépassé.'],
  [/PHONE/i, 'Ce numéro a été refusé par l’opérateur.'],
];

export const failureMessage = (reason: string | null) =>
  FAILURE_MESSAGES.find(([pattern]) => reason && pattern.test(reason))?.[1] ??
  'Le paiement n’a pas abouti.';

const bookingForPayment = {
  vehicle: { select: { make: true, model: true } },
  renter: {
    select: { firstName: true, lastName: true, email: true, phone: true, phoneVerifiedAt: true },
  },
} satisfies Prisma.BookingInclude;

type BookingForPayment = Prisma.BookingGetPayload<{ include: typeof bookingForPayment }>;

@Injectable()
export class PaymentsService implements OnModuleInit {
  private readonly logger = new Logger(PaymentsService.name);
  readonly settings: PaymentSettings;
  private readonly frontendUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly provider: PaymentProvider,
    private readonly jobs: PaymentJobs,
    private readonly transfers: TransfersService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly contracts: ContractsService,
    @Inject(REDIS) private readonly redis: Redis,
    config: ConfigService<Env, true>,
  ) {
    this.settings = paymentSettings(config);
    this.frontendUrl = config.get('FRONTEND_URL', { infer: true });
  }

  onModuleInit(): void {
    this.jobs.handle('payment-check', ({ paymentId }) => this.check(paymentId));
    this.jobs.handle('provider-event', async ({ kind, reference }) => {
      if (kind !== 'payment') return;
      const payment = await this.prisma.payment.findFirst({
        where: { provider: this.provider.name, providerReference: reference },
        select: { id: true },
      });
      if (payment) await this.check(payment.id, { force: true });
    });
    this.jobs.handle('sweep', () => this.sweep());
  }

  // Ce que le locataire peut payer maintenant, et sa dernière tentative.
  async options(user: AuthenticatedUser, bookingId: string) {
    const booking = await this.mine(user.id, bookingId);
    const latest = await this.prisma.payment.findFirst({
      where: { bookingId },
      orderBy: { createdAt: 'desc' },
    });
    if (latest?.status === 'PENDING') await this.refresh(latest);
    const current = latest
      ? await this.prisma.payment.findUniqueOrThrow({ where: { id: latest.id } })
      : null;
    const mobileMoney = paymentAmounts(booking, 'MOBILE_MONEY', this.settings);
    const card = paymentAmounts(booking, 'CARD', this.settings);
    const problem = this.problem(booking);
    const fresh = await this.prisma.booking.findUniqueOrThrow({
      where: { id: bookingId },
      select: { status: true },
    });
    return {
      payable: problem === null && current?.status !== 'PENDING',
      problem,
      bookingStatus: fresh.status,
      payBy: booking.payBy,
      rentalAmount: booking.totalAmount,
      depositAmount: booking.depositAmount,
      mobileMoney: {
        available: mobileMoney.amount <= this.settings.mobileMoneyMaxAmount,
        amount: mobileMoney.amount,
        feeAmount: mobileMoney.feesPaidBy === 'RENTER' ? mobileMoney.feeAmount : 0,
        maxAmount: this.settings.mobileMoneyMaxAmount,
      },
      card: {
        available: this.settings.cardEnabled,
        amount: card.amount,
        feeRateBps: CARD_FEE_RATE_BPS,
      },
      defaultPhone: booking.renter.phoneVerifiedAt ? booking.renter.phone : null,
      current: current ? await this.toDto(current) : null,
    };
  }

  async start(
    user: AuthenticatedUser,
    bookingId: string,
    input: StartPayment,
    context: RequestContext,
  ) {
    const booking = await this.mine(user.id, bookingId);
    if (input.method === 'CARD' && !this.settings.cardEnabled) {
      throw new UnprocessableEntityException({
        message: 'Le paiement par carte n’est pas encore disponible : payez par Mobile Money.',
        code: PAYMENT_METHOD_UNAVAILABLE,
      });
    }
    const amounts = paymentAmounts(booking, input.method, this.settings);
    if (input.method === 'MOBILE_MONEY' && amounts.amount > this.settings.mobileMoneyMaxAmount) {
      throw new UnprocessableEntityException({
        message: `Un paiement Mobile Money ne peut pas dépasser ${formatFcfa(this.settings.mobileMoneyMaxAmount)} : payez par carte.`,
        code: PAYMENT_METHOD_UNAVAILABLE,
      });
    }

    const now = new Date();
    const created = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR UPDATE`;
      const current = await tx.booking.findUniqueOrThrow({ where: { id: bookingId } });
      this.assertPayable(current, now);
      // Double clic ou requête renvoyée : la tentative en cours est rendue, sans en créer une autre.
      const pending = await tx.payment.findFirst({ where: { bookingId, status: 'PENDING' } });
      if (pending) return { payment: pending, isNew: false };
      const payment = await tx.payment.create({
        data: {
          bookingId,
          renterId: user.id,
          method: input.method,
          network: input.method === 'MOBILE_MONEY' ? input.network : null,
          phone: input.method === 'MOBILE_MONEY' ? input.phone : null,
          ...amounts,
          provider: this.provider.name,
          idempotencyKey: randomUUID(),
        },
      });
      return { payment, isNew: true };
    });
    if (!created.isNew) return this.toDto(created.payment);

    const payment = await this.send(created.payment, booking);
    await this.audit.record({
      action: 'payment.started',
      actorId: user.id,
      targetType: 'payment',
      targetId: payment.id,
      ...context,
      metadata: {
        bookingId,
        method: payment.method,
        network: payment.network,
        phone: maskedPhone(payment.phone),
        amount: payment.amount,
        feesPaidBy: payment.feesPaidBy,
        status: payment.status,
      },
    });
    if (payment.status === 'FAILED' && payment.failureReason === 'INVALID_PHONE') {
      throw new BadRequestException({
        message:
          'Ce numéro a été refusé par l’opérateur : vérifiez-le ou choisissez un autre réseau.',
        code: PAYMENT_PHONE_REFUSED,
      });
    }
    if (payment.status === 'FAILED' && payment.failureReason === 'PROVIDER_UNAVAILABLE') {
      throw new ServiceUnavailableException({
        message:
          'Le service de paiement ne répond pas : réessayez dans un instant ou changez de moyen de paiement.',
        code: PAYMENT_PROVIDER_UNAVAILABLE,
      });
    }
    // Délai de paiement presque atteint : l'expiration attend le résultat de cette tentative.
    if (booking.payBy) {
      const graceEnd = payment.createdAt.getTime() + this.settings.graceMinutes * 60_000;
      if (graceEnd > booking.payBy.getTime()) {
        await this.jobs.add(
          'booking-expire',
          { bookingId },
          { delayMs: graceEnd - Date.now() + 5_000, jobId: `booking-expire-${payment.id}` },
        );
      }
    }
    return this.toDto(payment);
  }

  // État d'une tentative ; s'il est en attente, l'agrégateur est interrogé (au plus toutes les 5 s).
  async findOne(user: AuthenticatedUser, bookingId: string, paymentId: string) {
    await this.mine(user.id, bookingId);
    const payment = await this.prisma.payment.findFirst({ where: { id: paymentId, bookingId } });
    if (!payment) throw new NotFoundException('Paiement introuvable.');
    if (payment.status === 'PENDING') await this.refresh(payment);
    return this.toDto(await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } }));
  }

  // Redemande l'état à l'agrégateur et l'applique. `force` : message de l'agrégateur, même si la
  // tentative est déjà close (un succès tardif après un abandon de notre côté).
  async check(paymentId: string, { force = false }: { force?: boolean } = {}): Promise<void> {
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment || payment.status === 'SUCCEEDED' || payment.status === 'SET_ASIDE') return;
    if (payment.status === 'FAILED' && !force) return;
    let result: ProviderResult;
    try {
      result = payment.providerReference
        ? await this.provider.paymentStatus(payment.providerReference)
        : await this.resend(payment);
    } catch (error) {
      if (error instanceof PaymentProviderError && !error.retryable && !payment.providerReference) {
        await this.fail(payment.id, error.kind);
        return;
      }
      this.logger.warn(`État du paiement ${payment.id} indisponible : ${(error as Error).message}`);
      await this.scheduleCheck(payment);
      return;
    }
    await this.apply(payment, result);
    const after = await this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (after.status === 'PENDING') await this.scheduleCheck(after);
  }

  // Rattrape les tentatives en attente dont les vérifications programmées se seraient perdues.
  async sweep(now = new Date()): Promise<void> {
    const stale = await this.prisma.payment.findMany({
      where: { status: 'PENDING', createdAt: { lt: new Date(now.getTime() - 120_000) } },
      orderBy: { createdAt: 'asc' },
      take: SWEEP_BATCH,
      select: { id: true },
    });
    for (const { id } of stale) await this.check(id);
  }

  private async send(payment: Payment, booking: BookingForPayment): Promise<Payment> {
    let result: ProviderResult & { paymentUrl?: string };
    try {
      result =
        payment.method === 'CARD'
          ? await this.provider.startCardPayment({
              amount: payment.amount,
              idempotencyKey: payment.idempotencyKey,
              description: this.description(booking),
              callbackInfo: payment.id,
              firstName: booking.renter.firstName,
              lastName: booking.renter.lastName,
              email: booking.renter.email,
              phone: booking.renter.phone,
              returnUrl: `${this.frontendUrl}/compte/reservations/${booking.id}/paiement?tentative=${payment.id}`,
              cancelUrl: `${this.frontendUrl}/compte/reservations/${booking.id}/paiement?tentative=${payment.id}`,
            })
          : await this.collect(payment, booking);
    } catch (error) {
      if (error instanceof PaymentProviderError && error.kind !== 'UNAVAILABLE') {
        return this.fail(payment.id, error.kind);
      }
      if (error instanceof PaymentProviderError) {
        return this.fail(payment.id, 'PROVIDER_UNAVAILABLE');
      }
      // Réponse perdue (coupure réseau) : la tentative reste en attente, la file renverra la même
      // demande avec la même clé d'idempotence.
      this.logger.warn(`Paiement ${payment.id} sans réponse : ${(error as Error).message}`);
      await this.scheduleCheck(payment);
      return payment;
    }
    const updated = await this.prisma.payment.update({
      where: { id: payment.id },
      data: { providerReference: result.reference, paymentUrl: result.paymentUrl ?? null },
    });
    await this.apply(updated, result);
    const after = await this.prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
    if (after.status === 'PENDING') await this.scheduleCheck(after);
    return after;
  }

  private collect(payment: Payment, booking: BookingForPayment) {
    return this.provider.collectMobileMoney({
      network: payment.network!,
      phone: payment.phone!,
      amount: payment.amount,
      idempotencyKey: payment.idempotencyKey,
      description: this.description(booking),
      callbackInfo: payment.id,
      firstName: booking.renter.firstName,
      lastName: booking.renter.lastName,
    });
  }

  // Même demande, même clé : l'agrégateur rend la transaction déjà créée au lieu d'en créer une autre.
  private async resend(payment: Payment): Promise<ProviderResult> {
    if (payment.method === 'CARD') {
      throw new PaymentProviderError('REJECTED', 'Session de carte sans référence.');
    }
    const booking = await this.prisma.booking.findUniqueOrThrow({
      where: { id: payment.bookingId },
      include: bookingForPayment,
    });
    const result = await this.collect(payment, booking);
    await this.prisma.payment.update({
      where: { id: payment.id },
      data: { providerReference: result.reference },
    });
    return result;
  }

  private async refresh(payment: Payment): Promise<void> {
    const fresh = await this.redis.set(
      `payment:live-check:${payment.id}`,
      '1',
      'EX',
      LIVE_CHECK_SECONDS,
      'NX',
    );
    if (fresh !== 'OK') return;
    await this.check(payment.id).catch((error: Error) =>
      this.logger.warn(`Vérification du paiement ${payment.id} : ${error.message}`),
    );
  }

  private async scheduleCheck(payment: Pick<Payment, 'id' | 'createdAt'>): Promise<void> {
    const age = Date.now() - payment.createdAt.getTime();
    if (age > PAYMENT_ABANDON_AFTER_MS) {
      await this.fail(payment.id, 'ABANDONED');
      return;
    }
    const elapsed = PAYMENT_CHECK_DELAYS_MS.reduce<number[]>(
      (sums, delay) => [...sums, (sums.at(-1) ?? 0) + delay],
      [],
    );
    const next = elapsed.find((at) => at > age + 1000) ?? age + PAYMENT_CHECK_EVERY_MS;
    await this.jobs.add(
      'payment-check',
      { paymentId: payment.id },
      { delayMs: next - age, jobId: `payment-check-${payment.id}-${next}` },
    );
  }

  private async fail(paymentId: string, reason: string): Promise<Payment> {
    await this.prisma.payment.updateMany({
      where: { id: paymentId, status: 'PENDING' },
      data: { status: 'FAILED', failureReason: reason.slice(0, 120), completedAt: new Date() },
    });
    return this.prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
  }

  // Applique l'état donné par l'agrégateur. Un paiement réussi confirme la réservation si elle attend
  // toujours son paiement ; sinon (expirée, annulée, déjà payée) il est remboursé en totalité.
  private async apply(
    payment: Payment,
    result: ProviderResult | PaymentStatusResult,
  ): Promise<void> {
    if (result.status === 'PENDING') return;
    if (result.status === 'SUCCEEDED') {
      const received = unexpectedAmount(payment, result);
      if (received) {
        await this.setAside(payment, received);
        return;
      }
    }
    if (result.status === 'FAILED') {
      if (payment.status === 'PENDING') {
        await this.fail(payment.id, result.reason ?? 'FAILED');
        await this.audit.record({
          action: 'payment.failed',
          targetType: 'payment',
          targetId: payment.id,
          metadata: { bookingId: payment.bookingId, reason: result.reason },
        });
      }
      return;
    }

    const now = new Date();
    const outcome = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${payment.bookingId}::uuid FOR UPDATE`;
      const { count } = await tx.payment.updateMany({
        where: { id: payment.id, status: { in: ['PENDING', 'FAILED'] } },
        data: { status: 'SUCCEEDED', failureReason: null, completedAt: now },
      });
      if (count === 0) return null;
      const booking = await tx.booking.findUniqueOrThrow({
        where: { id: payment.bookingId },
        include: {
          ...bookingForPayment,
          ownerUser: { select: { firstName: true, lastName: true } },
        },
      });
      await tx.ledgerEntry.create({
        data: {
          type: 'PAYMENT',
          amount: payment.amount,
          bookingId: booking.id,
          paymentId: payment.id,
        },
      });
      if (payment.method === 'MOBILE_MONEY' && payment.feeAmount > 0) {
        await tx.ledgerEntry.create({
          data: {
            type: 'PROVIDER_FEE',
            amount: payment.feeAmount,
            bookingId: booking.id,
            paymentId: payment.id,
            note: `Frais du paiement, à la charge de ${payment.feesPaidBy === 'RENTER' ? 'du locataire' : 'la plateforme'}`,
          },
        });
      }
      const vehicle = `${booking.vehicle.make} ${booking.vehicle.model}`;
      const dates = period(booking);
      const alreadyPaid = await tx.payment.count({
        where: { bookingId: booking.id, applied: true },
      });

      if (booking.status === 'ACCEPTED' && alreadyPaid === 0) {
        await tx.payment.update({ where: { id: payment.id }, data: { applied: true } });
        await tx.booking.update({
          where: { id: booking.id },
          data: { status: 'CONFIRMED', paidAt: now },
        });
        await tx.bookingEvent.create({
          data: {
            bookingId: booking.id,
            actorId: payment.renterId,
            fromStatus: 'ACCEPTED',
            toStatus: 'CONFIRMED',
          },
        });
        const payout = payoutAmounts(
          {
            grossAmount: booking.totalAmount,
            commissionAmount: commissionOf(booking.totalAmount, booking.commissionRateBps),
            debtAmount: 0,
          },
          this.settings,
        );
        const managers = await bookingManagers(tx, booking);
        const notifications = await Promise.all([
          this.notifications.record(
            {
              userId: booking.renterId,
              type: 'BOOKING_PAID',
              title: 'Réservation confirmée',
              body: `Votre paiement de ${formatFcfa(payment.amount)} est bien reçu : la réservation de la ${vehicle} ${dates} est confirmée. La caution (${formatFcfa(booking.depositAmount)}) vous sera rendue après l’état des lieux de retour. Le contrat de location est sur la réservation.`,
              link: `/compte/reservations/${booking.id}`,
            },
            tx,
          ),
          ...managers.map((userId) =>
            this.notifications.record(
              {
                userId,
                type: 'BOOKING_PAID',
                title: 'Réservation payée',
                body: `${shortName(booking.renter)} a payé la réservation de votre ${vehicle} ${dates}. Vous recevrez ${formatFcfa(payout.amount)} au départ, commission déduite. Le contrat de location est sur la réservation.`,
                link: `/compte/demandes/${booking.id}`,
              },
              tx,
            ),
          ),
        ]);
        return {
          confirmed: true,
          notificationIds: notifications.map(({ id }) => id),
          transferIds: [],
        };
      }

      // Arrivé trop tard ou en double : rendu en totalité, frais compris.
      const refund = await this.transfers.createRefund(tx, {
        bookingId: booking.id,
        renterId: booking.renterId,
        renterPhone: booking.renter.phoneVerifiedAt ? booking.renter.phone : null,
        reason: 'OVERPAYMENT',
        amount: payment.amount,
        source: payment,
        key: payment.id,
      });
      const transferIds = refund.ids;
      const why =
        alreadyPaid > 0
          ? 'la réservation était déjà payée'
          : booking.status === 'EXPIRED'
            ? 'le délai de paiement était passé'
            : 'la réservation n’attendait plus de paiement';
      const destination = refund.destination;
      const notification = await this.notifications.record(
        {
          userId: booking.renterId,
          type: 'PAYMENT_REFUNDED',
          title: 'Paiement remboursé',
          body: `Votre paiement de ${formatFcfa(payment.amount)} pour la ${vehicle} ${dates} est arrivé alors que ${why}. Il vous est remboursé en totalité ${destination}.`,
          link: `/compte/reservations/${booking.id}`,
        },
        tx,
      );
      return { confirmed: false, notificationIds: [notification.id], transferIds };
    });
    if (!outcome) return;

    // Contrat figé juste après la confirmation (CU-CON-01).
    if (outcome.confirmed) await this.contracts.freeze(payment.bookingId);
    await Promise.all(outcome.notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.transfers.schedule(outcome.transferIds);
    await this.audit.record({
      action: outcome.confirmed ? 'payment.succeeded' : 'payment.overpaid',
      targetType: 'payment',
      targetId: payment.id,
      metadata: { bookingId: payment.bookingId, amount: payment.amount },
    });
  }

  // Reçu, mais pas le montant ou la devise attendus (CU-PAI-01, erreur 7) : rien n'est confirmé ni
  // versé ; l'opératrice le rembourse en totalité (CU-ADM-03, variante B).
  private async setAside(payment: Payment, received: { amount: number; currency: string }) {
    const now = new Date();
    const applied = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.payment.updateMany({
        where: { id: payment.id, status: { in: ['PENDING', 'FAILED'] } },
        data: {
          status: 'SET_ASIDE',
          receivedAmount: received.amount,
          receivedCurrency: received.currency,
          failureReason: null,
          completedAt: now,
        },
      });
      if (count === 0) return false;
      if (received.currency === 'XOF' && received.amount > 0) {
        await tx.ledgerEntry.create({
          data: {
            type: 'PAYMENT',
            amount: received.amount,
            bookingId: payment.bookingId,
            paymentId: payment.id,
            note: `Mis de côté : ${payment.amount} XOF attendus`,
          },
        });
      }
      return true;
    });
    if (!applied) return;
    this.logger.error(
      `Paiement ${payment.id} mis de côté : ${received.amount} ${received.currency} reçus pour ${payment.amount} XOF attendus.`,
    );
    await this.audit.record({
      action: 'payment.set_aside',
      targetType: 'payment',
      targetId: payment.id,
      metadata: {
        bookingId: payment.bookingId,
        expectedAmount: payment.amount,
        receivedAmount: received.amount,
        receivedCurrency: received.currency,
      },
    });
  }

  private description(booking: { reference: string; vehicle: { make: string; model: string } }) {
    return `Dohoun ${booking.reference} ${booking.vehicle.make} ${booking.vehicle.model}`;
  }

  private problem(
    booking: { status: string; payBy: Date | null },
    now = new Date(),
  ): string | null {
    try {
      this.assertPayable(booking, now);
      return null;
    } catch (error) {
      return (error as Error).message;
    }
  }

  private assertPayable(booking: { status: string; payBy: Date | null }, now: Date) {
    if (booking.status === 'CONFIRMED') {
      throw new ConflictException({
        message: 'Cette réservation est déjà payée.',
        code: PAYMENT_NOT_PAYABLE,
      });
    }
    if (booking.status !== 'ACCEPTED') {
      throw new ConflictException({
        message: 'Cette réservation n’attend pas de paiement.',
        code: PAYMENT_NOT_PAYABLE,
      });
    }
    if (!booking.payBy || booking.payBy <= now) {
      throw new ConflictException({
        message: 'Le délai de paiement est passé.',
        code: PAYMENT_DEADLINE_PASSED,
      });
    }
  }

  private async mine(userId: string, bookingId: string): Promise<BookingForPayment> {
    const booking = await this.prisma.booking.findFirst({
      where: { id: bookingId, renterId: userId },
      include: bookingForPayment,
    });
    if (!booking) throw new NotFoundException('Réservation introuvable.');
    return booking;
  }

  private async toDto(payment: Payment) {
    const refunded =
      (payment.status === 'SUCCEEDED' || payment.status === 'SET_ASIDE') && !payment.applied
        ? await this.prisma.transfer.count({
            where: { paymentId: payment.id, reason: { in: ['OVERPAYMENT', 'SET_ASIDE_REFUND'] } },
          })
        : 0;
    return {
      id: payment.id,
      method: payment.method,
      network: payment.network,
      phone: maskedPhone(payment.phone),
      status: payment.status,
      amount: payment.amount,
      feeAmount:
        payment.method === 'MOBILE_MONEY' && payment.feesPaidBy === 'RENTER'
          ? payment.feeAmount
          : 0,
      failure:
        payment.status === 'FAILED'
          ? failureMessage(payment.failureReason)
          : payment.status === 'SET_ASIDE'
            ? 'Le montant reçu ne correspond pas à la réservation : il est mis de côté et Dohoun vous le rembourse. Vous pouvez payer de nouveau.'
            : null,
      paymentUrl: payment.status === 'PENDING' ? payment.paymentUrl : null,
      outcome: payment.applied
        ? ('CONFIRMED' as const)
        : refunded > 0
          ? ('REFUNDED' as const)
          : null,
      createdAt: payment.createdAt,
      completedAt: payment.completedAt,
    };
  }
}
