export const IMAGE_MAX_SIDE = 2000;
// Photos d'annonce : la plus grande est la première image de la fiche sur téléphone (environ 720 pixels
// réels de large). 960 px suffisent à l'écran et la gardent vers 60 à 100 Ko : la fiche s'affiche en
// moins de 2,5 s en 4G lente, contre 4,5 s à 2000 px (tâche 10.8, documentation/PERFORMANCES.md).
export const LISTING_PHOTO_MAX_SIDE = 960;
export const THUMBNAIL_MAX_SIDE = 480;
export const THUMBNAIL_MAX_BYTES = 300 * 1024;
const JPEG_QUALITY = 0.85;
const LISTING_PHOTO_QUALITY = 0.75;
const THUMBNAIL_QUALITY = 0.7;

const jpegName = (file: File, suffix = '') => `${file.name.replace(/\.\w+$/, '')}${suffix}.jpg`;

async function resizeToJpeg(file: File, maxSide: number, quality: number): Promise<Blob | null> {
  if (!file.type.startsWith('image/') || typeof createImageBitmap !== 'function') return null;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality),
    );
  } catch {
    return null;
  }
}

// Une photo de téléphone pèse souvent 4 à 8 Mo : réduite à 2000 px, elle reste lisible pour la
// vérification et ne coûte que quelques centaines de Ko de données mobiles.
export async function compressImage(
  file: File,
  maxSide: number = IMAGE_MAX_SIDE,
  quality: number = JPEG_QUALITY,
): Promise<File> {
  const blob = await resizeToJpeg(file, maxSide, quality);
  if (!blob || blob.size >= file.size) return file;
  return new File([blob], jpegName(file), { type: 'image/jpeg' });
}

export function compressListingPhoto(file: File): Promise<File> {
  return compressImage(file, LISTING_PHOTO_MAX_SIDE, LISTING_PHOTO_QUALITY);
}

// Petite version (480 px, quelques dizaines de Ko) affichée dans les listes de résultats. Sans
// miniature, l'API sert la photo en grand format : l'envoi ne dépend donc jamais de cette étape.
export async function createThumbnail(file: File): Promise<File | null> {
  const blob = await resizeToJpeg(file, THUMBNAIL_MAX_SIDE, THUMBNAIL_QUALITY);
  if (!blob || blob.size > THUMBNAIL_MAX_BYTES) return null;
  return new File([blob], jpegName(file, '-miniature'), { type: 'image/jpeg' });
}
