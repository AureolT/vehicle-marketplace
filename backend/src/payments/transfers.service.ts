import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import type {
  MobileNetwork,
  PaymentMethod,
  Prisma,
  TransferReason,
} from '../generated/prisma/client.js';
import { PaymentJobs } from './payment-jobs.js';
import { PaymentProvider } from './payment-provider.js';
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
  reason: Extract<TransferReason, 'CANCELLATION' | 'OVERPAYMENT' | 'DEPOSIT_RETURN'>;
  amount: number;
  // Paiement d'où vient l'argent : le remboursement repart vers le même numéro et le même réseau.
  source: RefundSource;
  // Une raison peut se produire plusieurs fois par réservation (paiement en trop) : la clé la distingue.
  key: string;
}

// Virements sortants (CU-PAI-02, CU-PAI-03). Ils sont créés dans la transaction de l'événement qui les
// justifie, puis envoyés par la file `payments`.
@Injectable()
export class TransfersService {
  readonly settings: PaymentSettings;

  constructor(
    private readonly provider: PaymentProvider,
    private readonly jobs: PaymentJobs,
    config: ConfigService<Env, true>,
  ) {
    this.settings = paymentSettings(config);
  }

  // Remboursement du locataire : frais toujours payés par la plateforme. Payé par carte, il attend que
  // le locataire choisisse le réseau de son numéro vérifié.
  async createRefund(tx: Prisma.TransactionClient, refund: NewRefund): Promise<string[]> {
    if (refund.amount <= 0) return [];
    const mobileMoney = refund.source.method === 'MOBILE_MONEY';
    const network = mobileMoney ? refund.source.network : null;
    const phone = mobileMoney ? refund.source.phone : refund.renterPhone;
    const ids: string[] = [];
    const parts = splitAmount(refund.amount, this.settings.payoutMaxAmount);
    for (const [index, amount] of parts.entries()) {
      const transfer = await tx.transfer.create({
        data: {
          dedupeKey: `refund:${refund.reason.toLowerCase()}:${refund.key}:${index + 1}`,
          kind: 'REFUND',
          reason: refund.reason,
          status: network && phone ? 'READY' : 'WAITING',
          waitingFor: network && phone ? null : 'RENTER_NETWORK',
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
    return ids;
  }

  // Après validation de la transaction qui a créé les virements.
  async schedule(transferIds: string[]): Promise<void> {
    await Promise.all(
      transferIds.map((transferId) => this.jobs.add('transfer-send', { transferId })),
    );
  }
}
