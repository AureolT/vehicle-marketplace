import { compressImage } from '@/lib/image-compression';
import { api, call, type CallResult } from './api/client';
import type { components } from './api/schema';
import { MAX_UPLOAD_BYTES } from './api/upload';
import type { ReviewAudience } from './reviews';

type Schemas = components['schemas'];

export type Dispute = Schemas['Dispute'];
export type DisputeReason = Schemas['DisputeReason'];
export type DisputeStatus = Schemas['DisputeStatus'];
export type DisputeDecision = Schemas['DisputeDecision'];
export type DisputeMessage = Schemas['DisputeMessage'];
export type BookingDisputes = Schemas['BookingDisputes'];
export type PartyReason = BookingDisputes['canOpen']['reasons'][number];

export const DISPUTE_TEXT_MAX = 2000;
export const DISPUTE_MAX_FILES = 5;
export const DISPUTE_FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export const disputeReasonLabels: Record<DisputeReason, string> = {
  DEPOSIT: 'Désaccord sur la caution',
  VEHICLE_PROBLEM: 'Véhicule non conforme ou en panne',
  RENTER_NO_SHOW: 'Locataire absent au départ',
  LATE_RETURN: 'Retard ou véhicule non rendu',
  OTHER: 'Autre problème',
};

export const disputeReasonHints: Record<PartyReason, string> = {
  VEHICLE_PROBLEM: 'Véhicule différent de l’annonce, panne ou problème pendant la location.',
  RENTER_NO_SHOW: 'Le locataire ne s’est pas présenté à l’heure de départ.',
  LATE_RETURN: 'Véhicule rendu très en retard, ou pas rendu.',
  OTHER: 'Tout autre désaccord sur cette location.',
};

export const disputeStatusLabels: Record<DisputeStatus, string> = {
  OPEN: 'En attente de réponse',
  IN_REVIEW: 'En cours d’analyse',
  RESOLVED: 'Décision rendue',
  WITHDRAWN: 'Retiré',
};

export const disputeStatusTones: Record<DisputeStatus, 'accent' | 'neutral' | 'success'> = {
  OPEN: 'accent',
  IN_REVIEW: 'accent',
  RESOLVED: 'success',
  WITHDRAWN: 'neutral',
};

export const isOpenDispute = (status: DisputeStatus) => status === 'OPEN' || status === 'IN_REVIEW';

export const disputePath = (audience: ReviewAudience, bookingId: string) =>
  audience === 'renter'
    ? `/compte/reservations/${bookingId}/litige`
    : `/compte/demandes/${bookingId}/litige`;

// Côté du compte dans le litige : le locataire, ou le loueur (propriétaire, titulaire ou gérant).
export const sideOf = (audience: ReviewAudience) =>
  audience === 'renter' ? ('RENTER' as const) : ('OWNER' as const);

// Pièce jointe refusée avant l'envoi : format ou nombre.
export function checkDisputeFiles(current: File[], added: File[]): string | null {
  if (added.some((file) => !DISPUTE_FILE_TYPES.includes(file.type))) {
    return 'Formats acceptés : photo JPEG, PNG ou WebP, ou PDF.';
  }
  if (current.length + added.length > DISPUTE_MAX_FILES) {
    return `${DISPUTE_MAX_FILES} pièces jointes au plus.`;
  }
  return null;
}

// Les photos sont réduites à 2000 px comme les autres ; un PDF part tel quel.
async function prepare(files: File[]): Promise<File[] | null> {
  const prepared = await Promise.all(
    files.map((file) => (file.type === 'application/pdf' ? file : compressImage(file))),
  );
  return prepared.some((file) => file.size > MAX_UPLOAD_BYTES) ? null : prepared;
}

const TOO_LARGE = {
  ok: false as const,
  error: { statusCode: 413, message: 'files: 8 Mo au plus par pièce jointe' },
};

function form(fields: Record<string, string>, files: File[]): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  for (const file of files) data.append('files', file, file.name);
  return data;
}

export async function openDispute(
  bookingId: string,
  body: { reason: PartyReason; description: string },
  files: File[],
): Promise<CallResult<Dispute>> {
  const prepared = await prepare(files);
  if (!prepared) return TOO_LARGE;
  return call(
    api.POST('/api/v1/bookings/{id}/disputes', {
      params: { path: { id: bookingId } },
      body,
      bodySerializer: () => form(body, prepared),
    }),
  );
}

export async function writeDisputeMessage(
  disputeId: string,
  body: string,
  files: File[],
): Promise<CallResult<Dispute>> {
  const prepared = await prepare(files);
  if (!prepared) return TOO_LARGE;
  return call(
    api.POST('/api/v1/disputes/{id}/messages', {
      params: { path: { id: disputeId } },
      body: { body },
      bodySerializer: () => form({ body }, prepared),
    }),
  );
}
