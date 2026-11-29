import createClient from 'openapi-fetch';
import type { components, paths } from './schema';

export const api = createClient<paths>({
  baseUrl: typeof window === 'undefined' ? '' : window.location.origin,
  credentials: 'same-origin',
  fetch: (request) => globalThis.fetch(request),
});

export type CallResult<T> = { ok: true; data: T } | { ok: false; error: unknown };

export async function call<T>(
  request: Promise<{ data?: T; error?: unknown }>,
): Promise<CallResult<T>> {
  try {
    const { data, error } = await request;
    return error === undefined ? { ok: true, data: data as T } : { ok: false, error };
  } catch {
    return { ok: false, error: undefined };
  }
}

export type UserProfile = components['schemas']['UserProfile'];
export type ErrorResponse = components['schemas']['ErrorResponse'];
export type Agency = components['schemas']['Agency'];
export type AgencyMember = components['schemas']['AgencyMember'];
export type AgencyInvitation = components['schemas']['AgencyInvitation'];
export type VerificationReviewItem = components['schemas']['VerificationReviewItem'];
export type VerificationReviewDetail = components['schemas']['VerificationReviewDetail'];
export type AppNotification = components['schemas']['Notification'];
