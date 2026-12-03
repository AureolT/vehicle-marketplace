import { z } from 'zod';
import { mobilePhoneSchema } from '../common/phone.js';
import { mobileNetworkSchema } from './payments.schemas.js';

export const beneficiaryQuerySchema = z.object({
  agencyId: z.uuid('identifiant invalide').optional().meta({
    description: 'Agence dont on est titulaire ; absent : mes versements de propriétaire',
  }),
});

export type BeneficiaryQuery = z.output<typeof beneficiaryQuerySchema>;

export const payoutAccountInputSchema = z.object({
  network: mobileNetworkSchema,
  phone: mobilePhoneSchema.meta({ description: 'Numéro Mobile Money qui recevra les versements' }),
  holderName: z
    .string()
    .trim()
    .min(2, '2 caractères au moins')
    .max(120, '120 caractères au plus')
    .meta({
      description: 'Nom du titulaire du compte Mobile Money',
      example: 'Cotonou Auto Location',
    }),
  code: z
    .string()
    .regex(/^\d{6}$/, 'Le code compte 6 chiffres')
    .meta({ description: 'Code reçu par SMS sur le numéro vérifié du compte Dohoun' }),
});

export type PayoutAccountInput = z.output<typeof payoutAccountInputSchema>;

export const payoutAccountSchema = z
  .object({
    network: mobileNetworkSchema,
    phone: z.string().meta({ description: 'Numéro masqué', example: '+229 01 97 •• •• 00' }),
    holderName: z.string(),
    usableFrom: z.iso
      .datetime()
      .meta({ description: 'Les versements partent vers ce compte à partir de cette date' }),
    pending: z
      .boolean()
      .meta({ description: 'true pendant le délai de sécurité qui suit un changement' }),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'PayoutAccount' });

export const payoutAccountStateSchema = z
  .object({
    account: payoutAccountSchema.nullable(),
    holdHours: z
      .int()
      .meta({ description: 'Délai de sécurité après un changement de compte, en heures' }),
    codePhone: z.string().nullable().meta({ description: 'Numéro masqué qui recevra le code SMS' }),
  })
  .meta({ id: 'PayoutAccountState' });

export const codeSentSchema = z
  .object({ message: z.string(), expiresAt: z.iso.datetime() })
  .meta({ id: 'PayoutAccountCodeSent' });

export const payoutSchema = z
  .object({
    id: z.uuid(),
    bookingId: z.uuid(),
    bookingReference: z.string().meta({ example: 'DH-7K3M9QX2' }),
    vehicle: z.string().meta({ example: 'Toyota RAV4' }),
    reason: z.enum(['DEPARTURE', 'LATE_CANCELLATION', 'DEPOSIT_RETENTION']).meta({
      description:
        'DEPARTURE : départ confirmé ; LATE_CANCELLATION : annulation tardive du locataire ; DEPOSIT_RETENTION : retenue sur la caution, sans commission',
    }),
    status: z.enum(['WAITING', 'READY', 'SENT', 'SUCCEEDED', 'ACTION_REQUIRED']).meta({
      description:
        'WAITING : en attente du compte de versement ; READY : à envoyer ; SENT : envoyé ; SUCCEEDED : versé ; ACTION_REQUIRED : refusé, compte à corriger',
    }),
    amount: z.int().meta({ description: 'Montant versé, en FCFA' }),
    grossAmount: z.int().meta({ description: 'Montant de départ (prix ou part retenue)' }),
    commissionAmount: z.int(),
    withheldAmount: z.int().meta({ description: 'Dette retenue' }),
    feeAmount: z
      .int()
      .meta({ description: 'Frais du virement déduits (0 si la plateforme les paie)' }),
    part: z.int(),
    network: mobileNetworkSchema.nullable(),
    phone: z.string().nullable(),
    holdUntil: z.iso
      .datetime()
      .nullable()
      .meta({ description: 'Délai de sécurité après un changement de compte' }),
    waitingFor: z.string().nullable(),
    failure: z.string().nullable(),
    createdAt: z.iso.datetime(),
    completedAt: z.iso.datetime().nullable(),
  })
  .meta({ id: 'Payout' });

export const payoutListSchema = z
  .object({
    summary: z.object({
      paidAmount: z.int().meta({ description: 'Total versé' }),
      pendingAmount: z.int().meta({ description: 'Total à venir' }),
      debtAmount: z.int().meta({ description: 'Dette restant à retenir' }),
    }),
    payouts: z.array(payoutSchema),
  })
  .meta({ id: 'PayoutList' });
