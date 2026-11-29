import { z } from 'zod';

const documentExpiresOnSchema = z.iso
  .date('date au format AAAA-MM-JJ attendue')
  .meta({ description: 'Date d’expiration inscrite sur la pièce', example: '2031-05-14' });

const documentSchema = <const R extends readonly [string, ...string[]]>(
  roles: R,
  description: string,
) =>
  z.object({
    role: z.enum(roles).meta({ description }),
    fileId: z
      .uuid('identifiant de fichier invalide')
      .meta({ description: 'Fichier envoyé au préalable par `POST /files`' }),
  });

export const submitIdentitySchema = z
  .object({
    documentType: z.enum(['NATIONAL_ID_CARD', 'CIP', 'PASSPORT']).meta({
      description:
        'NATIONAL_ID_CARD et CIP : recto, verso et selfie ; PASSPORT : page photo (FRONT) et selfie',
    }),
    documentExpiresOn: documentExpiresOnSchema,
    documents: z
      .array(
        documentSchema(
          ['FRONT', 'BACK', 'SELFIE'],
          'FRONT et BACK : fichiers envoyés avec l’usage IDENTITY_DOCUMENT ; SELFIE : usage SELFIE',
        ),
      )
      .min(1)
      .max(3),
  })
  .meta({ id: 'SubmitIdentityVerification' });

export const submitDriverLicenseSchema = z
  .object({
    documentType: z.enum(['BENIN_DRIVER_LICENSE', 'INTERNATIONAL_DRIVER_LICENSE']).meta({
      description:
        'BENIN_DRIVER_LICENSE : recto et verso ; INTERNATIONAL_DRIVER_LICENSE : recto, verso facultatif',
    }),
    documentExpiresOn: documentExpiresOnSchema,
    documents: z
      .array(documentSchema(['FRONT', 'BACK'], 'Fichiers envoyés avec l’usage DRIVER_LICENSE'))
      .min(1)
      .max(2),
  })
  .meta({ id: 'SubmitDriverLicenseVerification' });

const rejectionReasonSchema = z
  .enum([
    'UNREADABLE',
    'EXPIRED',
    'SELFIE_MISMATCH',
    'INCOMPLETE',
    'DOCUMENT_NOT_ACCEPTED',
    'OTHER',
  ])
  .meta({
    description:
      'UNREADABLE : illisible ; EXPIRED : pièce expirée ; SELFIE_MISMATCH : le selfie ne correspond pas ; INCOMPLETE : dossier incomplet ; DOCUMENT_NOT_ACCEPTED : pièce non acceptée ; OTHER : autre (voir la précision)',
  });

const DOCUMENT_ROLES = [
  'FRONT',
  'BACK',
  'SELFIE',
  'RCCM',
  'IFU',
  'REGISTRATION_CERTIFICATE',
  'INSURANCE',
  'TECHNICAL_INSPECTION',
  'POWER_OF_ATTORNEY',
] as const;

export const verificationRequestSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(['IDENTITY', 'DRIVER_LICENSE', 'AGENCY', 'VEHICLE']),
    status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).meta({
      description: 'PENDING : en attente d’examen ; APPROVED : validé ; REJECTED : refusé',
    }),
    agencyId: z.uuid().nullable(),
    vehicleId: z.uuid().nullable(),
    documentType: z
      .enum([
        'NATIONAL_ID_CARD',
        'CIP',
        'PASSPORT',
        'BENIN_DRIVER_LICENSE',
        'INTERNATIONAL_DRIVER_LICENSE',
      ])
      .nullable(),
    documentExpiresOn: z.iso.date().nullable(),
    insuranceExpiresOn: z.iso
      .date()
      .nullable()
      .meta({ description: 'Dossier de véhicule : fin de validité de l’assurance' }),
    inspectionExpiresOn: z.iso
      .date()
      .nullable()
      .meta({ description: 'Dossier de véhicule : fin de validité de la visite technique' }),
    submittedAt: z.iso.datetime(),
    reviewedAt: z.iso.datetime().nullable(),
    rejectionReason: rejectionReasonSchema.nullable(),
    reviewerNote: z
      .string()
      .nullable()
      .meta({ description: 'Message de l’administrateur à la personne' }),
    documents: z.array(z.object({ role: z.enum(DOCUMENT_ROLES), fileId: z.uuid() })),
  })
  .meta({ id: 'VerificationRequest' });

const personStatusSchema = z.object({
  status: z.enum(['NONE', 'PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED']).meta({
    description:
      'NONE : aucun dossier ; PENDING : en cours d’examen ; VERIFIED : vérifiée ; REJECTED : dernier dossier refusé ; EXPIRED : pièce expirée, à renouveler',
  }),
  requestId: z.uuid().nullable().meta({ description: 'Dossier qui détermine le statut' }),
  documentExpiresOn: z.iso.date().nullable(),
  rejectionReason: rejectionReasonSchema.nullable(),
  reviewerNote: z.string().nullable(),
});

export const myVerificationSchema = z
  .object({
    identity: personStatusSchema.meta({ id: 'PersonVerificationStatus' }),
    driverLicense: personStatusSchema,
  })
  .meta({ id: 'MyVerification' });

export const verificationIdParamSchema = z.uuid('identifiant invalide');

export type SubmitIdentity = z.output<typeof submitIdentitySchema>;
export type SubmitDriverLicense = z.output<typeof submitDriverLicenseSchema>;

export const submitAgencyVerificationSchema = z
  .object({
    documents: z
      .array(
        documentSchema(
          ['RCCM', 'IFU'],
          'RCCM : registre du commerce ; IFU : identifiant fiscal. Fichiers envoyés avec l’usage AGENCY_DOCUMENT',
        ),
      )
      .min(1)
      .max(2),
  })
  .meta({ id: 'SubmitAgencyVerification' });

export const agencyVerificationSchema = z
  .object({
    agencyStatus: z.enum(['PENDING_VERIFICATION', 'VERIFIED', 'SUSPENDED']),
    ownerIdentityStatus: z
      .enum(['NONE', 'PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED'])
      .meta({ description: 'Statut de la pièce d’identité du titulaire actuel' }),
    latestRequest: verificationRequestSchema.nullable().meta({
      description: 'Dernier dossier d’agence déposé, avec la décision et son motif',
    }),
  })
  .meta({ id: 'AgencyVerification' });

export type SubmitAgencyVerification = z.output<typeof submitAgencyVerificationSchema>;

export const reviewListQuerySchema = z.object({
  status: z
    .enum(['PENDING', 'APPROVED', 'REJECTED'])
    .default('PENDING')
    .meta({ description: 'PENDING par défaut : la file d’examen, du plus ancien au plus récent' }),
  kind: z.enum(['IDENTITY', 'DRIVER_LICENSE', 'AGENCY', 'VEHICLE']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20).meta({ example: 20 }),
  cursor: z.uuid().optional().meta({ description: 'Valeur `nextCursor` de la page précédente' }),
});

const reviewApplicantSchema = z.object({
  id: z.uuid(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string(),
  phone: z.string().nullable(),
});

export const reviewItemSchema = verificationRequestSchema
  .extend({
    reviewedById: z.uuid().nullable().meta({ description: 'Administrateur qui a décidé' }),
    applicant: reviewApplicantSchema,
    agency: z.object({ id: z.uuid(), name: z.string(), city: z.string() }).nullable(),
    vehicle: z
      .object({
        id: z.uuid(),
        make: z.string(),
        model: z.string(),
        year: z.int(),
        registrationNumber: z.string(),
        ownerUserId: z.uuid().nullable(),
        agencyId: z.uuid().nullable(),
      })
      .nullable()
      .meta({ description: 'Dossier de véhicule : le véhicule, immatriculation comprise' }),
  })
  .meta({ id: 'VerificationReviewItem' });

export const reviewPageSchema = z
  .object({
    data: z.array(reviewItemSchema),
    nextCursor: z.uuid().nullable().meta({ description: 'null sur la dernière page' }),
  })
  .meta({ id: 'VerificationReviewPage' });

export const reviewDetailSchema = reviewItemSchema
  .extend({
    documents: z.array(
      z.object({
        role: z.enum(DOCUMENT_ROLES),
        fileId: z.uuid(),
        contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
        size: z.int(),
        url: z.string().meta({ description: 'Lien de lecture signé, valable 5 minutes' }),
        urlExpiresAt: z.iso.datetime(),
      }),
    ),
    ownerIdentityStatus: z
      .enum(['NONE', 'PENDING', 'VERIFIED', 'REJECTED', 'EXPIRED'])
      .nullable()
      .meta({
        description: 'Dossier d’agence : statut de la pièce d’identité du titulaire actuel',
      }),
  })
  .meta({ id: 'VerificationReviewDetail' });

export const rejectVerificationSchema = z
  .object({
    reason: rejectionReasonSchema,
    note: z.string().trim().max(500, '500 caractères maximum').optional().meta({
      description: 'Message montré à la personne ; obligatoire avec le motif OTHER',
      example: 'La photo du recto est floue, merci de la reprendre à la lumière du jour.',
    }),
  })
  .meta({ id: 'RejectVerificationRequest' });

export type ReviewListQuery = z.output<typeof reviewListQuerySchema>;
export type RejectVerification = z.output<typeof rejectVerificationSchema>;
