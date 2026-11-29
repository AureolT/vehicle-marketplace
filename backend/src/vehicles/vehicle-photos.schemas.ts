import { z } from 'zod';

export const photoViewSchema = z.enum(['FRONT', 'BACK', 'SIDE', 'INTERIOR', 'OTHER']).meta({
  description:
    'FRONT : avant ; BACK : arrière ; SIDE : côté ; INTERIOR : intérieur ; OTHER : autre (coffre, tableau de bord…)',
});

export const uploadPhotoSchema = z
  .object({ view: photoViewSchema })
  .meta({ id: 'UploadVehiclePhotoFields' });

export const vehiclePhotoSchema = z
  .object({
    id: z.uuid(),
    view: photoViewSchema,
    position: z
      .int()
      .meta({ description: 'Ordre d’affichage ; la photo 0 est la photo principale' }),
    contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    size: z.int(),
    url: z.string().meta({
      description:
        'Annonce publiée : adresse publique de la photo. Sinon : lien temporaire (5 minutes), réservé aux gestionnaires de l’annonce',
    }),
    thumbnailUrl: z.string().meta({
      description:
        'Miniature pour les listes (la photo en grand format pour une photo envoyée sans miniature)',
    }),
    createdAt: z.iso.datetime(),
  })
  .meta({ id: 'VehiclePhoto' });

export const vehiclePhotoListSchema = z.array(vehiclePhotoSchema).meta({ id: 'VehiclePhotoList' });

export const reorderPhotosSchema = z
  .object({
    photoIds: z
      .array(z.uuid('identifiant invalide'))
      .min(1)
      .max(15)
      .meta({ description: 'Toutes les photos de l’annonce, dans le nouvel ordre' }),
  })
  .meta({ id: 'ReorderVehiclePhotosRequest' });

export const idParamSchema = z.uuid('identifiant invalide');

export const photoSizeQuerySchema = z.object({
  taille: z
    .enum(['miniature'])
    .optional()
    .meta({ description: 'miniature : petite version pour les listes ; absent : grand format' }),
});

export type PhotoSizeQuery = z.output<typeof photoSizeQuerySchema>;

export type PhotoView = z.output<typeof photoViewSchema>;
export type ReorderPhotos = z.output<typeof reorderPhotosSchema>;
