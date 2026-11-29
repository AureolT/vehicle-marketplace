import type { VehiclePhotoView } from '../generated/prisma/client.js';

export const PHOTO_POLICY = {
  max: 15,
  maxBytes: 8 * 1024 * 1024,
  maxThumbnailBytes: 300 * 1024,
  maxUploadsPerHour: 60,
  requiredViews: ['FRONT', 'BACK', 'SIDE', 'INTERIOR'] as VehiclePhotoView[],
  publicCacheSeconds: 365 * 24 * 3600,
} as const;

const VIEW_LABELS: Record<VehiclePhotoView, string> = {
  FRONT: 'l’avant',
  BACK: 'l’arrière',
  SIDE: 'un côté',
  INTERIOR: 'l’intérieur',
  OTHER: 'autre',
};

// Une annonce envoyée pour vérification ou publiée doit montrer le véhicule sous tous ses angles.
export function photoSetProblem(views: VehiclePhotoView[]): string | null {
  const missing = PHOTO_POLICY.requiredViews.filter((view) => !views.includes(view));
  if (missing.length > 0) {
    return `photos manquantes : ${missing.map((view) => VIEW_LABELS[view]).join(', ')}`;
  }
  return null;
}
