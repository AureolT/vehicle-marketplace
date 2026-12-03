import { z } from 'zod';
import { mobilePhoneSchema } from '../common/phone.js';

export const mobileNetworkSchema = z.enum(['MTN', 'MOOV', 'CELTIIS']).meta({
  id: 'MobileNetwork',
  description: 'MTN : MTN Mobile Money ; MOOV : Moov Money ; CELTIIS : Celtiis Cash',
});

export const startPaymentSchema = z.discriminatedUnion('method', [
  z.object({
    method: z.literal('MOBILE_MONEY'),
    network: mobileNetworkSchema,
    phone: mobilePhoneSchema.meta({ description: 'Numéro Mobile Money qui paie' }),
  }),
  z.object({ method: z.literal('CARD') }),
]);

export const paymentIdParamSchema = z.uuid('identifiant invalide');

export const paymentSchema = z
  .object({
    id: z.uuid(),
    method: z.enum(['MOBILE_MONEY', 'CARD']),
    network: mobileNetworkSchema.nullable(),
    phone: z
      .string()
      .nullable()
      .meta({ description: 'Numéro masqué', example: '+229 01 97 •• •• 00' }),
    status: z.enum(['PENDING', 'SUCCEEDED', 'FAILED', 'SET_ASIDE']).meta({
      description:
        'PENDING : en attente de confirmation ; SUCCEEDED : reçu ; FAILED : n’a pas abouti ; SET_ASIDE : reçu avec un montant ou une devise inattendus, mis de côté sans confirmer la réservation puis remboursé par Dohoun',
    }),
    amount: z.int().meta({ description: 'Montant demandé, en FCFA' }),
    feeAmount: z
      .int()
      .meta({ description: 'Frais Mobile Money à la charge du locataire (0 sinon)' }),
    failure: z
      .string()
      .nullable()
      .meta({ description: 'Pourquoi le paiement n’a pas abouti, en clair ; null sinon' }),
    paymentUrl: z.string().nullable().meta({
      description: 'Carte : page de paiement de l’agrégateur, tant que le paiement est en attente',
    }),
    outcome: z.enum(['CONFIRMED', 'REFUNDED']).nullable().meta({
      description:
        'CONFIRMED : ce paiement a confirmé la réservation ; REFUNDED : arrivé trop tard ou en double, il est remboursé',
    }),
    createdAt: z.iso.datetime(),
    completedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'Payment' });

export const paymentOptionsSchema = z
  .object({
    payable: z.boolean().meta({ description: 'true si un paiement peut être lancé maintenant' }),
    problem: z.string().nullable().meta({ description: 'Pourquoi le paiement est impossible' }),
    bookingStatus: z.string().meta({ example: 'ACCEPTED' }),
    payBy: z.iso.datetime().nullable(),
    rentalAmount: z.int(),
    depositAmount: z.int(),
    mobileMoney: z.object({
      available: z.boolean(),
      amount: z.int().meta({ description: 'Montant à payer par Mobile Money' }),
      feeAmount: z
        .int()
        .meta({ description: 'Frais ajoutés au locataire (0 si la plateforme les paie)' }),
      maxAmount: z.int().meta({ description: 'Plafond d’un paiement Mobile Money' }),
    }),
    card: z.object({
      available: z.boolean(),
      amount: z
        .int()
        .meta({ description: 'Montant demandé ; FeexPay y ajoute ses frais de carte' }),
      feeRateBps: z.object({
        min: z.int().meta({ example: 350 }),
        max: z.int().meta({ example: 390 }),
      }),
    }),
    defaultPhone: z.string().nullable().meta({ description: 'Numéro vérifié du compte' }),
    current: paymentSchema.nullable().meta({ description: 'Dernière tentative de paiement' }),
  })
  .meta({ id: 'PaymentOptions' });

export type StartPayment = z.output<typeof startPaymentSchema>;

export const refundSchema = z
  .object({
    id: z.uuid(),
    reason: z.enum(['CANCELLATION', 'OVERPAYMENT', 'DEPOSIT_RETURN']).meta({
      description:
        'CANCELLATION : annulation ; OVERPAYMENT : paiement arrivé trop tard ou en double ; DEPOSIT_RETURN : caution',
    }),
    status: z.enum(['WAITING', 'READY', 'SENT', 'SUCCEEDED', 'ACTION_REQUIRED']).meta({
      description:
        'WAITING : attend le choix du réseau ; READY : à envoyer ; SENT : envoyé, en attente de confirmation ; SUCCEEDED : reçu ; ACTION_REQUIRED : refusé, choisir un réseau',
    }),
    amount: z.int().meta({ description: 'Montant rendu, en FCFA (frais payés par la plateforme)' }),
    part: z.int().meta({ description: 'Numéro du virement quand le montant est découpé' }),
    network: mobileNetworkSchema.nullable(),
    phone: z.string().nullable().meta({ description: 'Numéro masqué' }),
    waitingFor: z.string().nullable().meta({
      description: 'RENTER_NETWORK : le locataire doit choisir le réseau ; sinon attente interne',
    }),
    failure: z.string().nullable().meta({ description: 'Pourquoi le virement a été refusé' }),
    createdAt: z.iso.datetime(),
    completedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'Refund' });

export const refundListSchema = z.array(refundSchema).meta({ id: 'RefundList' });

export const refundNetworkSchema = z.object({
  network: mobileNetworkSchema.meta({ description: 'Réseau du numéro vérifié du compte' }),
});

export type RefundNetwork = z.output<typeof refundNetworkSchema>;
