import { z } from 'zod';

export const FILE_POLICY = {
  maxBytes: 8 * 1024 * 1024,
  maxUploadsPerHour: 30,
  signedUrlSeconds: 5 * 60,
} as const;

export const filePurposeSchema = z
  .enum(['IDENTITY_DOCUMENT', 'SELFIE', 'DRIVER_LICENSE', 'AGENCY_DOCUMENT', 'VEHICLE_DOCUMENT'])
  .meta({
    description:
      'IDENTITY_DOCUMENT : pièce d’identité ; SELFIE : photo du visage ; DRIVER_LICENSE : permis ; AGENCY_DOCUMENT : RCCM, IFU… ; VEHICLE_DOCUMENT : carte grise, assurance, visite technique, procuration',
  });

export const uploadFileSchema = z
  .object({ purpose: filePurposeSchema })
  .meta({ id: 'UploadFileFields' });

export const storedFileSchema = z
  .object({
    id: z.uuid(),
    purpose: filePurposeSchema,
    contentType: z
      .enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
      .meta({ description: 'Type réel, déduit du contenu du fichier' }),
    size: z.int().meta({ description: 'Taille en octets', example: 482915 }),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'StoredFile' });

export const storedFileWithUrlSchema = storedFileSchema
  .extend({
    url: z.string().meta({ description: 'Lien de lecture signé, valable 5 minutes' }),
    urlExpiresAt: z.iso.datetime(),
  })
  .meta({ id: 'StoredFileWithUrl' });

export const fileIdParamSchema = z.uuid('identifiant invalide');

export type FilePurpose = z.output<typeof filePurposeSchema>;
