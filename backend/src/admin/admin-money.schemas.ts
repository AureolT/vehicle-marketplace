import { z } from 'zod';
import { mobileNetworkSchema } from '../payments/payments.schemas.js';

const iso = z.string().meta({ format: 'date-time' });

export const adminTransferSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(['REFUND', 'PAYOUT']),
    reason: z.string(),
    status: z.enum(['WAITING', 'READY', 'SENT', 'SUCCEEDED', 'ACTION_REQUIRED']),
    waitingFor: z.string().nullable().meta({
      description:
        'PLATFORM_BALANCE : solde du canal insuffisant ; PROVIDER_SETUP : réglage de l’agrégateur',
    }),
    bookingId: z.uuid(),
    bookingReference: z.string(),
    recipient: z.string().meta({ description: 'Locataire, propriétaire ou agence' }),
    amount: z.int(),
    network: mobileNetworkSchema.nullable(),
    phone: z.string().nullable().meta({ description: 'Numéro masqué' }),
    failureReason: z.string().nullable(),
    failure: z.string().nullable().meta({ description: 'Motif en clair' }),
    attempts: z.int(),
    nextAttemptAt: iso.nullable(),
    createdAt: iso,
    updatedAt: iso,
  })
  .meta({ id: 'AdminTransfer' });

export const adminMoneySchema = z
  .object({
    today: z.object({
      paidAmount: z.int().meta({ description: 'Virements reçus aujourd’hui (heure du Bénin)' }),
      paidCount: z.int(),
      queued: z.int().meta({ description: 'Virements à envoyer ou envoyés, sans réponse' }),
      failed: z.int().meta({ description: 'Virements à corriger' }),
      debtors: z.int().meta({ description: 'Bénéficiaires avec un solde négatif' }),
    }),
    actionRequired: z.array(
      adminTransferSchema.extend({
        retryable: z.boolean(),
        blockedBy: z.string().nullable().meta({ description: 'Pourquoi la relance est refusée' }),
      }),
    ),
    waiting: z.array(
      z.object({
        network: mobileNetworkSchema.nullable(),
        count: z.int(),
        totalAmount: z.int().meta({ description: 'Solde nécessaire, hors frais' }),
        oldestAt: iso,
        transfers: z.array(adminTransferSchema),
      }),
    ),
    setAsidePayments: z.array(
      z.object({
        id: z.uuid(),
        bookingId: z.uuid(),
        bookingReference: z.string(),
        renter: z.string(),
        method: z.enum(['MOBILE_MONEY', 'CARD']),
        network: mobileNetworkSchema.nullable(),
        phone: z.string().nullable(),
        expectedAmount: z.int(),
        receivedAmount: z.int(),
        receivedCurrency: z.string(),
        receivedAt: iso,
        refunded: z.boolean(),
        refundStatus: z.string().nullable(),
      }),
    ),
    debts: z.array(
      z.object({
        ownerUserId: z.uuid().nullable(),
        agencyId: z.uuid().nullable(),
        name: z.string(),
        debtAmount: z.int(),
        settledAmount: z.int().meta({ description: 'Déjà retenu sur des versements' }),
        remainingAmount: z.int(),
      }),
    ),
  })
  .meta({ id: 'AdminMoney' });

export const retryWaitingSchema = z
  .object({ network: mobileNetworkSchema })
  .meta({ id: 'RetryWaitingTransfersRequest' });

export const retryWaitingResultSchema = z
  .object({ network: mobileNetworkSchema, retried: z.int() })
  .meta({ id: 'RetryWaitingTransfersResult' });

export const setAsideRefundSchema = z
  .object({ paymentId: z.uuid(), amount: z.int(), transferIds: z.array(z.uuid()) })
  .meta({ id: 'SetAsideRefund' });

export type RetryWaitingInput = z.output<typeof retryWaitingSchema>;
