import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuditService } from '../audit/audit.service.js';
import { formatFcfa } from '../bookings/booking-messages.js';
import type { Env } from '../config/env.schema.js';
import type {
  MobileNetwork,
  PaymentMethod,
  Prisma,
  Transfer,
  TransferReason,
} from '../generated/prisma/client.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { activeAccount, beneficiaryHolders, payoutsLink } from './beneficiary.js';
import { destinationOf } from './payment-labels.js';
import { PaymentJobs } from './payment-jobs.js';
import {
  PaymentProvider,
  PaymentProviderError,
  plainText,
  type ProviderResult,
} from './payment-provider.js';
import { feeOf, paymentSettings, type PaymentSettings, splitAmount } from './payment-rules.js';

export interface RefundSource {
  id: string;
  method: PaymentMethod;
  network: MobileNetwork | null;
  phone: string | null;
}

export interface NewRefund {
  bookingId: string;
  renterId: string;
  renterPhone: string | null;
  reason: Extract<
    TransferReason,
    'CANCELLATION' | 'OVERPAYMENT' | 'DEPOSIT_RETURN' | 'DISPUTE_REFUND' | 'SET_ASIDE_REFUND'
  >;
  amount: number;
  // Paiement d'où vient l'argent : le remboursement repart vers le même numéro et le même réseau.
  source: RefundSource;
  // Une raison peut se produire plusieurs fois par réservation (paiement en trop) : la clé la distingue.
  key: string;
}

export const TRANSFER_POLICY = {
  // Après un échec passager : nouvel essai 1 min, 10 min puis 1 h plus tard.
  retryDelaysMs: [60_000, 600_000, 3_600_000],
  // Virement envoyé : état redemandé 30 s, 2 min, 10 min après, puis toutes les 30 min.
  checkDelaysMs: [30_000, 120_000, 600_000],
  checkEveryMs: 1_800_000,
  // Solde du canal insuffisant ou réglage de l'agrégateur à corriger : attente, sans compter d'essai.
  waitMs: 1_800_000,
  // Un envoi pris par un travail ne peut pas être repris par un autre pendant ce temps.
  claimMs: 300_000,
  sweepBatch: 100,
} as const;

// Refus définitifs : un nouvel essai vers le même numéro échouerait de la même façon.
const DEFINITIVE_FAILURE = /INVALID|NOT_FOUND|UNKNOWN_PHONE|BLOCKED|PHONE|NOT_ALLOWED|REJECTED/i;

const RETRY_MESSAGES: [RegExp, string][] = [
  [/PHONE|INVALID|NOT_FOUND/i, 'Le numéro a été refusé par l’opérateur.'],
  [/BLOCKED|NOT_ALLOWED|REJECTED/i, 'Le compte Mobile Money a refusé le virement.'],
  [/UNAVAILABLE/i, 'Le service de paiement n’a pas répondu après plusieurs essais.'],
];

export const transferFailureMessage = (reason: string | null) =>
  RETRY_MESSAGES.find(([pattern]) => reason && pattern.test(reason))?.[1] ??
  'Le virement n’a pas abouti.';

type TransferWithBooking = Transfer & {
  booking: { reference: string; ownerUserId: string | null; agencyId: string | null };
};

// Virements sortants (CU-PAI-02, CU-PAI-03). Ils sont créés dans la transaction de l'événement qui les
// justifie, puis envoyés par la file `payments`. Un virement n'est renvoyé que si l'agrégateur l'a
// déclaré échoué ; sinon son état est redemandé. Une même clé d'idempotence accompagne chaque envoi
// tant que l'agrégateur n'a pas répondu : un envoi répété après une coupure ne crée pas de doublon.
@Injectable()
export class TransfersService implements OnModuleInit {
  private readonly logger = new Logger(TransfersService.name);
  readonly settings: PaymentSettings;

  get providerName(): string {
    return this.provider.name;
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly provider: PaymentProvider,
    private readonly jobs: PaymentJobs,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    config: ConfigService<Env, true>,
  ) {
    this.settings = paymentSettings(config);
  }

  onModuleInit(): void {
    this.jobs.handle('transfer-send', ({ transferId }) => this.send(transferId));
    this.jobs.handle('transfer-check', ({ transferId }) => this.check(transferId));
    this.jobs.handle('provider-event', async ({ kind, reference }) => {
      if (kind !== 'transfer') return;
      const transfer = await this.prisma.transfer.findFirst({
        where: { provider: this.provider.name, providerReference: reference },
        select: { id: true },
      });
      if (transfer) await this.check(transfer.id);
    });
    this.jobs.handle('sweep', () => this.sweep());
  }

  // Remboursement du locataire : frais toujours payés par la plateforme. Payé par carte, il attend que
  // le locataire choisisse le réseau de son numéro vérifié.
  async createRefund(tx: Prisma.TransactionClient, refund: NewRefund) {
    const mobileMoney = refund.source.method === 'MOBILE_MONEY';
    const network = mobileMoney ? refund.source.network : null;
    const phone = mobileMoney ? refund.source.phone : refund.renterPhone;
    const waiting = !network || !phone;
    const destination = waiting
      ? 'sur votre Mobile Money : choisissez le réseau de votre numéro depuis la réservation'
      : destinationOf(network, phone);
    const ids: string[] = [];
    if (refund.amount <= 0) return { ids, waiting: false, destination };
    const parts = splitAmount(refund.amount, this.settings.payoutMaxAmount);
    for (const [index, amount] of parts.entries()) {
      const transfer = await tx.transfer.create({
        data: {
          dedupeKey: `refund:${refund.reason.toLowerCase()}:${refund.key}:${index + 1}`,
          kind: 'REFUND',
          reason: refund.reason,
          status: waiting ? 'WAITING' : 'READY',
          waitingFor: waiting ? 'RENTER_NETWORK' : null,
          bookingId: refund.bookingId,
          paymentId: refund.source.id,
          renterId: refund.renterId,
          network,
          phone,
          amount,
          grossAmount: amount,
          feeAmount: feeOf(amount, this.settings.payoutFeeBps),
          feeRateBps: this.settings.payoutFeeBps,
          feesPaidBy: 'PLATFORM',
          part: index + 1,
          provider: this.provider.name,
          idempotencyKey: randomUUID(),
        },
        select: { id: true },
      });
      ids.push(transfer.id);
    }
    return { ids, waiting, destination };
  }

  // Après validation de la transaction qui a créé ou débloqué les virements ; `at` : fin d'un délai de
  // sécurité (compte de versement changé), avant laquelle le virement ne part pas.
  async schedule(transferIds: string[], at: Date | null = null): Promise<void> {
    const delayMs = at ? at.getTime() - Date.now() + 1000 : 0;
    await Promise.all(
      transferIds.map((transferId) =>
        at
          ? this.jobs.add(
              'transfer-send',
              { transferId },
              { delayMs, jobId: `transfer-hold-${transferId}-${at.getTime()}` },
            )
          : this.jobs.add('transfer-send', { transferId }),
      ),
    );
  }

  // Envoie un virement prêt. Sans effet s'il n'est pas prêt, en attente d'un délai, ou déjà pris.
  async send(transferId: string, now = new Date()): Promise<void> {
    const claimUntil = new Date(now.getTime() + TRANSFER_POLICY.claimMs);
    const { count } = await this.prisma.transfer.updateMany({
      where: {
        id: transferId,
        status: 'READY',
        OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }],
        AND: [{ OR: [{ holdUntil: null }, { holdUntil: { lte: now } }] }],
      },
      data: { attempts: { increment: 1 }, nextAttemptAt: claimUntil, waitingFor: null },
    });
    if (count === 0) return;
    let transfer = await this.load(transferId);
    if (transfer.kind === 'PAYOUT' && transfer.amount > 0) {
      const ready = await this.payoutDestination(transfer, now);
      if (!ready) return;
      transfer = ready;
    }

    if (transfer.amount === 0) {
      await this.succeed(transfer, null, now);
      return;
    }
    let result: ProviderResult;
    try {
      result = await this.provider.sendTransfer({
        network: transfer.network!,
        phone: transfer.phone!,
        amount: transfer.amount,
        idempotencyKey: transfer.idempotencyKey,
        motif: plainText(
          `${transfer.kind === 'REFUND' ? 'Remboursement' : 'Versement'} ${transfer.booking.reference}`,
          30,
        ),
        callbackInfo: transfer.id,
      });
    } catch (error) {
      await this.sendFailed(transfer, error, now);
      return;
    }
    await this.prisma.transfer.update({
      where: { id: transfer.id },
      data: {
        status: 'SENT',
        providerReference: result.reference,
        sentAt: now,
        failureReason: null,
        nextAttemptAt: new Date(now.getTime() + TRANSFER_POLICY.checkDelaysMs[0]),
      },
    });
    await this.audit.record({
      action: 'transfer.sent',
      targetType: 'transfer',
      targetId: transfer.id,
      metadata: { attempt: transfer.attempts, amount: transfer.amount, status: result.status },
    });
    await this.apply({ ...transfer, status: 'SENT', providerReference: result.reference }, result);
  }

  // Redemande l'état d'un virement envoyé.
  async check(transferId: string, now = new Date()): Promise<void> {
    const transfer = await this.load(transferId);
    if (transfer.status !== 'SENT' || !transfer.providerReference) return;
    let result: ProviderResult;
    try {
      result = await this.provider.transferStatus(transfer.providerReference);
    } catch (error) {
      this.logger.warn(
        `État du virement ${transfer.id} indisponible : ${(error as Error).message}`,
      );
      await this.scheduleCheck(transfer, now);
      return;
    }
    await this.apply(transfer, result, now);
  }

  // Rattrape les virements dont le travail programmé se serait perdu.
  async sweep(now = new Date()): Promise<void> {
    const before = new Date(now.getTime() - 60_000);
    const due = await this.prisma.transfer.findMany({
      where: {
        status: { in: ['READY', 'SENT'] },
        OR: [
          { nextAttemptAt: { lte: before } },
          { nextAttemptAt: null, createdAt: { lte: before } },
        ],
        AND: [{ OR: [{ holdUntil: null }, { holdUntil: { lte: now } }] }],
      },
      orderBy: { createdAt: 'asc' },
      take: TRANSFER_POLICY.sweepBatch,
      select: { id: true, status: true },
    });
    for (const { id, status } of due) {
      if (status === 'READY') await this.send(id, now);
      else await this.check(id, now);
    }
  }

  private async apply(transfer: TransferWithBooking, result: ProviderResult, now = new Date()) {
    if (result.status === 'SUCCEEDED') {
      await this.succeed(transfer, result.reference, now);
      return;
    }
    if (result.status === 'PENDING') {
      await this.scheduleCheck(transfer, now);
      return;
    }
    // Déclaré échoué par l'agrégateur : un nouvel essai est un nouveau virement, avec une autre clé.
    const reason = (result.reason ?? 'FAILED').slice(0, 120);
    if (DEFINITIVE_FAILURE.test(reason) || transfer.attempts >= this.settings.maxAttempts) {
      await this.actionRequired(transfer, reason, 'SENT');
      return;
    }
    const at = this.retryAt(transfer.attempts, now);
    const { count } = await this.prisma.transfer.updateMany({
      where: { id: transfer.id, status: 'SENT' },
      data: {
        status: 'READY',
        providerReference: null,
        idempotencyKey: randomUUID(),
        failureReason: reason,
        nextAttemptAt: at,
      },
    });
    if (count === 0) return;
    await this.audit.record({
      action: 'transfer.failed',
      targetType: 'transfer',
      targetId: transfer.id,
      metadata: { attempt: transfer.attempts, reason, retryAt: at.toISOString() },
    });
    await this.jobs.add(
      'transfer-send',
      { transferId: transfer.id },
      {
        delayMs: at.getTime() - now.getTime(),
        jobId: `transfer-send-${transfer.id}-${transfer.attempts}`,
      },
    );
  }

  // L'envoi n'a pas reçu de réponse exploitable. La clé d'idempotence est gardée : si l'agrégateur a
  // malgré tout créé le virement, le prochain envoi le retrouve au lieu d'en créer un second.
  private async sendFailed(transfer: TransferWithBooking, error: unknown, now: Date) {
    const kind = error instanceof PaymentProviderError ? error.kind : 'UNAVAILABLE';
    const message = (error as Error).message;
    if (kind === 'INSUFFICIENT_BALANCE' || kind === 'CONFIGURATION') {
      const at = new Date(now.getTime() + TRANSFER_POLICY.waitMs);
      const waitingFor = kind === 'INSUFFICIENT_BALANCE' ? 'PLATFORM_BALANCE' : 'PROVIDER_SETUP';
      await this.prisma.transfer.update({
        where: { id: transfer.id },
        data: { attempts: { decrement: 1 }, nextAttemptAt: at, waitingFor, failureReason: kind },
      });
      // Alerte pour l'opératrice (écran en phase 9) : le journal d'audit et les journaux du serveur.
      this.logger.error(
        `Virement ${transfer.id} en attente (${waitingFor}, réseau ${transfer.network}) : ${message}`,
      );
      await this.audit.record({
        action: 'transfer.waiting',
        targetType: 'transfer',
        targetId: transfer.id,
        metadata: { waitingFor, network: transfer.network, amount: transfer.amount, message },
      });
      await this.jobs.add(
        'transfer-send',
        { transferId: transfer.id },
        { delayMs: TRANSFER_POLICY.waitMs, jobId: `transfer-wait-${transfer.id}-${at.getTime()}` },
      );
      return;
    }
    if (kind === 'INVALID_PHONE' || kind === 'REJECTED') {
      await this.actionRequired(transfer, kind, 'READY');
      return;
    }
    if (transfer.attempts >= this.settings.maxAttempts) {
      await this.actionRequired(transfer, 'PROVIDER_UNAVAILABLE', 'READY');
      return;
    }
    const at = this.retryAt(transfer.attempts, now);
    this.logger.warn(
      `Virement ${transfer.id} non envoyé (essai ${transfer.attempts}) : ${message}`,
    );
    await this.prisma.transfer.update({
      where: { id: transfer.id },
      data: { nextAttemptAt: at, failureReason: 'PROVIDER_UNAVAILABLE' },
    });
    await this.jobs.add(
      'transfer-send',
      { transferId: transfer.id },
      {
        delayMs: at.getTime() - now.getTime(),
        jobId: `transfer-send-${transfer.id}-${transfer.attempts}`,
      },
    );
  }

  private async succeed(transfer: TransferWithBooking, reference: string | null, now: Date) {
    const notificationIds = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.transfer.updateMany({
        where: { id: transfer.id, status: { in: ['READY', 'SENT'] } },
        data: {
          status: 'SUCCEEDED',
          providerReference: reference ?? transfer.providerReference,
          completedAt: now,
          nextAttemptAt: null,
          failureReason: null,
        },
      });
      if (count === 0) return null;
      const beneficiary = { ownerUserId: transfer.ownerUserId, agencyId: transfer.agencyId };
      if (transfer.amount > 0) {
        await tx.ledgerEntry.create({
          data: {
            type: transfer.kind === 'REFUND' ? 'REFUND' : 'PAYOUT',
            amount: transfer.amount,
            bookingId: transfer.bookingId,
            transferId: transfer.id,
            ...beneficiary,
          },
        });
      }
      if (transfer.amount > 0 && transfer.feeAmount > 0) {
        await tx.ledgerEntry.create({
          data: {
            type: 'PROVIDER_FEE',
            amount: transfer.feeAmount,
            bookingId: transfer.bookingId,
            transferId: transfer.id,
            ...beneficiary,
            note: `Frais du virement, à la charge de ${transfer.feesPaidBy === 'BENEFICIARY' ? 'du bénéficiaire' : 'la plateforme'}`,
          },
        });
      }
      if (transfer.amount === 0) return [];
      const parts = await this.partsOf(tx, transfer);
      const destination = destinationOf(transfer.network!, transfer.phone);
      const what = `${formatFcfa(transfer.amount)} ${destination}${parts > 1 ? ` (virement ${transfer.part} sur ${parts})` : ''}`;
      if (transfer.kind === 'REFUND') {
        const notification = await this.notifications.record(
          {
            userId: transfer.renterId!,
            type: 'REFUND_SENT',
            title: 'Remboursement envoyé',
            body: `Remboursement envoyé : ${what}, pour la réservation ${transfer.booking.reference}.`,
            link: `/compte/reservations/${transfer.bookingId}`,
          },
          tx,
        );
        return [notification.id];
      }
      const managers = await beneficiaryHolders(tx, transfer);
      const notifications = await Promise.all(
        managers.map((userId) =>
          this.notifications.record(
            {
              userId,
              type: 'PAYOUT_SENT',
              title: 'Versement envoyé',
              body: `Versement envoyé : ${what}, pour la réservation ${transfer.booking.reference}.`,
              link: payoutsLink(transfer),
            },
            tx,
          ),
        ),
      );
      return notifications.map(({ id }) => id);
    });
    if (notificationIds === null) return;
    await Promise.all(notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.audit.record({
      action: 'transfer.succeeded',
      targetType: 'transfer',
      targetId: transfer.id,
      metadata: { kind: transfer.kind, reason: transfer.reason, amount: transfer.amount },
    });
  }

  // Refus définitif ou essais épuisés : quelqu'un doit corriger le numéro (CU-PAI-02, CU-PAI-03).
  private async actionRequired(
    transfer: TransferWithBooking,
    reason: string,
    from: 'READY' | 'SENT',
  ) {
    const notificationIds = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.transfer.updateMany({
        where: { id: transfer.id, status: from },
        data: {
          status: 'ACTION_REQUIRED',
          failureReason: reason.slice(0, 120),
          nextAttemptAt: null,
          // Un refus déclaré par l'agrégateur clôt ce virement : le prochain envoi en sera un nouveau.
          ...(from === 'SENT' ? { providerReference: null, idempotencyKey: randomUUID() } : {}),
        },
      });
      if (count === 0) return null;
      const amount = formatFcfa(transfer.amount);
      if (transfer.kind === 'REFUND') {
        const notification = await this.notifications.record(
          {
            userId: transfer.renterId!,
            type: 'REFUND_ACTION_REQUIRED',
            title: 'Remboursement à corriger',
            body: `Le remboursement de ${amount} pour la réservation ${transfer.booking.reference} n’a pas pu être envoyé ${destinationOf(transfer.network!, transfer.phone)}. Choisissez le réseau de votre numéro vérifié depuis la réservation pour qu’il reparte.`,
            link: `/compte/reservations/${transfer.bookingId}`,
          },
          tx,
        );
        return [notification.id];
      }
      const managers = await beneficiaryHolders(tx, transfer);
      const notifications = await Promise.all(
        managers.map((userId) =>
          this.notifications.record(
            {
              userId,
              type: 'PAYOUT_ACTION_REQUIRED',
              title: 'Versement à corriger',
              body: `Le versement de ${amount} pour la réservation ${transfer.booking.reference} n’a pas pu être envoyé ${destinationOf(transfer.network!, transfer.phone)}. Vérifiez le compte de versement : il repartira vers le compte corrigé.`,
              link: payoutsLink(transfer),
            },
            tx,
          ),
        ),
      );
      return notifications.map(({ id }) => id);
    });
    if (notificationIds === null) return;
    await Promise.all(notificationIds.map((id) => this.notifications.scheduleEmail(id)));
    await this.audit.record({
      action: 'transfer.action_required',
      targetType: 'transfer',
      targetId: transfer.id,
      metadata: { kind: transfer.kind, reason, attempts: transfer.attempts },
    });
  }

  // Versement : il part vers le compte de versement en service au moment de l'envoi (CU-PAI-04). Un
  // compte changé depuis la création du versement le remplace, après son délai de sécurité. Rend null
  // et libère le virement s'il doit encore attendre.
  private async payoutDestination(
    transfer: TransferWithBooking,
    now: Date,
  ): Promise<TransferWithBooking | null> {
    const account = await activeAccount(this.prisma, transfer);
    const release = { attempts: { decrement: 1 }, nextAttemptAt: null };
    if (!account) {
      await this.prisma.transfer.updateMany({
        where: { id: transfer.id, status: 'READY' },
        data: { ...release, status: 'WAITING', waitingFor: 'PAYOUT_ACCOUNT' },
      });
      return null;
    }
    // Un envoi resté sans réponse garde sa destination et sa clé : il a peut-être abouti.
    const uncertain = transfer.failureReason === 'PROVIDER_UNAVAILABLE';
    if (account.id !== transfer.payoutAccountId && !uncertain) {
      transfer = await this.prisma.transfer.update({
        where: { id: transfer.id },
        data: {
          payoutAccountId: account.id,
          network: account.network,
          phone: account.phone,
          idempotencyKey: randomUUID(),
        },
        include: { booking: { select: { reference: true, ownerUserId: true, agencyId: true } } },
      });
    }
    if (account.usableFrom > now && transfer.payoutAccountId === account.id) {
      await this.prisma.transfer.update({
        where: { id: transfer.id },
        data: { ...release, holdUntil: account.usableFrom },
      });
      await this.jobs.add(
        'transfer-send',
        { transferId: transfer.id },
        {
          delayMs: account.usableFrom.getTime() - now.getTime() + 1000,
          jobId: `transfer-hold-${transfer.id}-${account.usableFrom.getTime()}`,
        },
      );
      return null;
    }
    return transfer;
  }

  private async scheduleCheck(transfer: Pick<Transfer, 'id' | 'sentAt'>, now: Date) {
    const age = now.getTime() - (transfer.sentAt ?? now).getTime();
    const elapsed = TRANSFER_POLICY.checkDelaysMs.reduce<number[]>(
      (sums, delay) => [...sums, (sums.at(-1) ?? 0) + delay],
      [],
    );
    const next = elapsed.find((at) => at > age + 1000) ?? age + TRANSFER_POLICY.checkEveryMs;
    await this.prisma.transfer.updateMany({
      where: { id: transfer.id, status: 'SENT' },
      data: { nextAttemptAt: new Date(now.getTime() + next - age) },
    });
    await this.jobs.add(
      'transfer-check',
      { transferId: transfer.id },
      { delayMs: next - age, jobId: `transfer-check-${transfer.id}-${next}` },
    );
  }

  private retryAt(attempts: number, now: Date): Date {
    const delays = TRANSFER_POLICY.retryDelaysMs;
    return new Date(now.getTime() + delays[Math.min(attempts - 1, delays.length - 1)]);
  }

  private partsOf(tx: Prisma.TransactionClient, transfer: Transfer): Promise<number> {
    return tx.transfer.count({
      where: {
        bookingId: transfer.bookingId,
        kind: transfer.kind,
        reason: transfer.reason,
        paymentId: transfer.paymentId,
      },
    });
  }

  private load(transferId: string): Promise<TransferWithBooking> {
    return this.prisma.transfer.findUniqueOrThrow({
      where: { id: transferId },
      include: { booking: { select: { reference: true, ownerUserId: true, agencyId: true } } },
    });
  }
}
