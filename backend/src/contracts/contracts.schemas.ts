import { z } from 'zod';

const acceptance = z
  .object({
    at: z.iso.datetime().nullable(),
    by: z.string().nullable().optional(),
  })
  .meta({ id: 'ContractAcceptance' });

export const contractSchema = z
  .object({
    status: z.enum(['DRAFT', 'ACCEPTED']).meta({
      description:
        'DRAFT : projet, avant le paiement (rien n’est figé) ; ACCEPTED : figé au paiement, accepté par les deux parties',
    }),
    bookingId: z.uuid(),
    reference: z.string(),
    templateVersion: z.int(),
    sha256: z
      .string()
      .nullable()
      .meta({ description: 'Empreinte SHA-256 du contrat figé ; null pour un projet' }),
    frozenAt: z.iso.datetime().nullable(),
    cancelledAt: z.iso
      .datetime()
      .nullable()
      .meta({ description: 'Réservation annulée après le paiement' }),
    owner: z.discriminatedUnion('kind', [
      z.object({
        kind: z.literal('OWNER'),
        firstName: z.string(),
        lastName: z.string(),
        identityVerified: z.boolean(),
      }),
      z.object({
        kind: z.literal('AGENCY'),
        name: z.string(),
        city: z.string(),
        verified: z.boolean(),
        representedBy: z.string().nullable(),
      }),
    ]),
    renter: z.object({
      firstName: z.string(),
      lastName: z.string(),
      identityVerified: z.boolean(),
      driverLicenseVerified: z.boolean(),
    }),
    vehicle: z.object({
      make: z.string(),
      model: z.string(),
      year: z.int(),
      color: z.string(),
      registrationNumber: z.string(),
      city: z.string(),
      district: z.string(),
    }),
    period: z.object({
      startsOn: z.iso.date(),
      endsOn: z.iso.date(),
      days: z.int(),
      withDriver: z.boolean(),
      dailyMileageLimitKm: z.int().nullable(),
      includedKm: z.int().nullable(),
    }),
    price: z
      .object({
        currency: z.string(),
        dailyPrice: z.int(),
        baseAmount: z.int(),
        discountPercent: z.int(),
        discountAmount: z.int(),
        driverAmount: z.int(),
        totalAmount: z.int(),
        depositAmount: z.int(),
        commissionRateBps: z.int(),
        commissionAmount: z.int(),
      })
      .nullable()
      .meta({ description: 'null pour le chauffeur, qui ne voit aucun montant' }),
    clauses: z.array(z.object({ id: z.string(), title: z.string(), text: z.string() })),
    acceptances: z.object({ owner: acceptance, renter: acceptance }),
  })
  .meta({ id: 'Contract' });

export type ContractView = z.infer<typeof contractSchema>;
