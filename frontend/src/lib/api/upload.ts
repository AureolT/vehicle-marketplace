import { compressImage, compressListingPhoto, createThumbnail } from '@/lib/image-compression';
import { api, call, type CallResult } from './client';
import type { components } from './schema';

export type FilePurpose = components['schemas']['UploadFileFields']['purpose'];
export type StoredFile = components['schemas']['StoredFile'];

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

export async function uploadFile(
  file: File,
  purpose: FilePurpose,
): Promise<CallResult<StoredFile>> {
  const content = await compressImage(file);
  if (content.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: { statusCode: 413, message: 'Fichier trop volumineux (8 Mo maximum).' },
    };
  }
  return call(
    api.POST('/api/v1/files', {
      body: { purpose },
      bodySerializer: () => {
        const form = new FormData();
        form.append('purpose', purpose);
        form.append('file', content, content.name);
        return form;
      },
    }),
  );
}

export type VehiclePhotoUpload = components['schemas']['VehiclePhoto'];

export async function uploadVehiclePhoto(
  vehicleId: string,
  file: File,
  view: components['schemas']['UploadVehiclePhotoFields']['view'],
): Promise<CallResult<VehiclePhotoUpload>> {
  const [content, thumbnail] = await Promise.all([
    compressListingPhoto(file),
    createThumbnail(file),
  ]);
  if (content.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: { statusCode: 413, message: 'Photo trop volumineuse (8 Mo maximum).' },
    };
  }
  return call(
    api.POST('/api/v1/vehicles/{id}/photos', {
      params: { path: { id: vehicleId } },
      body: { view },
      bodySerializer: () => {
        const form = new FormData();
        form.append('view', view);
        form.append('file', content, content.name);
        if (thumbnail) form.append('thumbnail', thumbnail, thumbnail.name);
        return form;
      },
    }),
  );
}

export type InspectionFileKind = components['schemas']['InspectionFileKind'];

// Photo d'état des lieux, réduite à 2000 px comme les autres ; un justificatif PDF part tel quel.
export async function uploadInspectionFile(
  bookingId: string,
  kind: 'departure' | 'return',
  file: File,
  fileKind: InspectionFileKind,
  damageId?: string,
): Promise<CallResult<components['schemas']['InspectionState']>> {
  const content = file.type === 'application/pdf' ? file : await compressImage(file);
  if (content.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: { statusCode: 413, message: 'Fichier trop volumineux (8 Mo maximum).' },
    };
  }
  return call(
    api.POST('/api/v1/bookings/{id}/inspections/{kind}/files', {
      params: { path: { id: bookingId, kind } },
      body: { kind: fileKind, ...(damageId ? { damageId } : {}) } as never,
      bodySerializer: () => {
        const form = new FormData();
        form.append('kind', fileKind);
        if (damageId) form.append('damageId', damageId);
        form.append('file', content, content.name);
        return form;
      },
    }),
  );
}
