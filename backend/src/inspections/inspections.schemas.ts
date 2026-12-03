import { z } from 'zod';
import { INSPECTION_POLICY } from './inspection-rules.js';

export const inspectionKindParamSchema = z.enum(['departure', 'return']);
export type InspectionKindParam = z.infer<typeof inspectionKindParamSchema>;

const requiredView = z.enum(INSPECTION_POLICY.requiredViews);
export const inspectionFileKindSchema = z
  .enum([...INSPECTION_POLICY.requiredViews, 'EXTRA', 'DAMAGE', 'RETENTION_PROOF'])
  .meta({
    id: 'InspectionFileKind',
    description:
      'Vues obligatoires (avant, arrière, côtés gauche et droit, tableau de bord, intérieur avant et arrière, coffre), photo en plus, photo d’un dégât, justificatif d’une retenue (retour)',
  });

export const fuelLevelSchema = z
  .enum(['EMPTY', 'QUARTER', 'HALF', 'THREE_QUARTERS', 'FULL'])
  .meta({ id: 'FuelLevel' });
export const cleanlinessSchema = z
  .enum(['CLEAN', 'NEEDS_CLEANING', 'DIRTY'])
  .meta({ id: 'Cleanliness' });
export const equipmentSchema = z
  .enum(['SPARE_WHEEL', 'JACK', 'WARNING_TRIANGLE', 'SAFETY_VEST', 'VEHICLE_PAPERS'])
  .meta({ id: 'InspectionEquipment' });

export const retentionReasonSchema = z
  .enum(['DAMAGE', 'FUEL', 'MILEAGE', 'CLEANING', 'LATE_RETURN', 'OTHER'])
  .meta({
    id: 'RetentionReason',
    description: 'Dégât, carburant, kilomètres en plus, nettoyage, retour en retard, autre',
  });

const comment = z
  .string()
  .trim()
  .min(3, 'au moins 3 caractères')
  .max(INSPECTION_POLICY.commentMaxLength);

export const inspectionReadingsSchema = z
  .object({
    odometerKm: z.int().min(0).max(INSPECTION_POLICY.maxOdometerKm).nullable().optional(),
    fuelLevel: fuelLevelSchema.nullable().optional(),
    cleanliness: cleanlinessSchema.nullable().optional(),
    equipment: z.array(equipmentSchema).max(5).optional(),
    notes: z.string().trim().max(INSPECTION_POLICY.commentMaxLength).nullable().optional(),
    retention: z
      .object({
        amount: z.int().min(1).meta({ description: 'FCFA, au plus la caution' }),
        reason: retentionReasonSchema,
        comment,
      })
      .strict()
      .nullable()
      .optional()
      .meta({ description: 'Retour seulement : retenue demandée sur la caution ; null l’annule' }),
  })
  .strict()
  .meta({ id: 'InspectionReadings' });
export type InspectionReadings = z.infer<typeof inspectionReadingsSchema>;

export const uploadInspectionFileSchema = z.object({
  kind: inspectionFileKindSchema,
  damageId: z.uuid().optional(),
});

export const newDamageSchema = z
  .object({
    area: z.string().trim().min(2).max(80),
    description: z.string().trim().min(3).max(300),
  })
  .strict()
  .meta({ id: 'NewInspectionDamage' });
export type NewDamage = z.infer<typeof newDamageSchema>;

export const signInspectionSchema = z
  .object({
    version: z.int().min(1).meta({ description: 'Version relue par le locataire' }),
    code: z
      .string()
      .regex(/^\d{6}$/, 'code à 6 chiffres')
      .optional()
      .meta({ description: 'Code SMS du locataire, quand il signe sur le téléphone du loueur' }),
    comment: comment.optional(),
  })
  .strict()
  .meta({ id: 'SignInspection' });
export type SignInspection = z.infer<typeof signInspectionSchema>;

export const differenceSchema = z
  .object({ version: z.int().min(1), comment })
  .strict()
  .meta({ id: 'InspectionDifference' });
export type Difference = z.infer<typeof differenceSchema>;

export const contestSchema = z
  .object({ version: z.int().min(1), comment })
  .strict()
  .meta({ id: 'InspectionContest' });
export type Contest = z.infer<typeof contestSchema>;

const inspectionFile = z
  .object({
    id: z.uuid(),
    kind: inspectionFileKindSchema,
    contentType: z.string(),
    url: z.url().meta({ description: 'Lien de lecture signé, valable 5 minutes' }),
    takenAt: z.iso.datetime().meta({ description: 'Heure de réception par le serveur' }),
  })
  .meta({ id: 'InspectionFile' });

const person = z.string().nullable();

export const inspectionSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(['DEPARTURE', 'RETURN']),
    status: z.enum(['DRAFT', 'SUBMITTED', 'SIGNED', 'CONTESTED']),
    version: z
      .int()
      .meta({ description: 'Augmente à chaque envoi ; le locataire signe une version' }),
    odometerKm: z.int().nullable(),
    fuelLevel: fuelLevelSchema.nullable(),
    cleanliness: cleanlinessSchema.nullable(),
    equipment: z.array(equipmentSchema),
    notes: z.string().nullable(),
    photos: z.array(inspectionFile),
    damages: z.array(
      z.object({
        id: z.uuid(),
        area: z.string(),
        description: z.string(),
        photos: z.array(inspectionFile),
      }),
    ),
    missing: z.array(requiredView).meta({ description: 'Vues obligatoires encore sans photo' }),
    depositAmount: z.int().meta({ description: 'Caution de la réservation, FCFA' }),
    retention: z
      .object({ amount: z.int(), reason: retentionReasonSchema, comment: z.string().nullable() })
      .nullable()
      .meta({ description: 'Retour : retenue demandée sur la caution' }),
    respondBy: z.iso.datetime().nullable().meta({
      description: 'Retour : fin du délai de réponse du locataire, puis acceptation tacite',
    }),
    submittedAt: z.iso.datetime().nullable(),
    submittedBy: person,
    answeredAt: z.iso.datetime().nullable(),
    answerMethod: z.enum(['APP', 'SMS_CODE', 'TACIT']).nullable(),
    renterComment: z.string().nullable(),
    remarks: z.array(
      z.object({
        kind: z.enum(['DIFFERENCE', 'REOPENED']),
        version: z.int(),
        text: z.string().nullable(),
        author: person,
        createdAt: z.iso.datetime(),
      }),
    ),
  })
  .meta({ id: 'Inspection' });

export const inspectionStateSchema = z
  .object({
    kind: z.enum(['DEPARTURE', 'RETURN']),
    party: z.enum(['RENTER', 'MANAGER', 'DRIVER']),
    bookingStatus: z.string(),
    opensAt: z.iso.datetime(),
    closesAt: z.iso.datetime(),
    editable: z
      .boolean()
      .meta({ description: 'Le compte peut remplir ou corriger l’état des lieux maintenant' }),
    signable: z
      .boolean()
      .meta({ description: 'Le locataire peut signer maintenant (ou faire signer avec un code)' }),
    renterPhone: z
      .string()
      .nullable()
      .meta({ description: 'Numéro masqué qui recevra le code ; null sans numéro vérifié' }),
    contestable: z
      .boolean()
      .meta({ description: 'Retour, locataire : la retenue peut être contestée maintenant' }),
    departure: inspectionSchema
      .nullable()
      .meta({ description: 'Retour : l’état des lieux de départ signé, pour comparer' }),
    mileage: z
      .object({
        includedKm: z.int().nullable().meta({ description: 'null : kilométrage illimité' }),
        drivenKm: z.int().nullable(),
      })
      .nullable()
      .meta({ description: 'Retour : kilomètres parcourus depuis le départ et inclus' }),
    notProvided: z.object({ from: z.iso.datetime(), allowed: z.boolean() }).nullable().meta({
      description: 'Départ, locataire : à partir de quand le véhicule peut être déclaré non remis',
    }),
    inspection: inspectionSchema.nullable(),
  })
  .meta({ id: 'InspectionState' });

export type InspectionStateView = z.infer<typeof inspectionStateSchema>;
