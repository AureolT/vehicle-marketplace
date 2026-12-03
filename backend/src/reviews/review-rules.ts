import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';

export const REVIEW_POLICY = {
  commentMaxLength: 1000,
  reportCommentMaxLength: 500,
  reportsPerHour: 20,
  pageSize: 10,
  batchSize: 200,
} as const;

export interface ReviewSettings {
  windowDays: number;
  reminderDays: number;
  minForAverage: number;
}

export const reviewSettings = (config: ConfigService<Env, true>): ReviewSettings => ({
  windowDays: config.get('REVIEW_WINDOW_DAYS', { infer: true }),
  reminderDays: config.get('REVIEW_REMINDER_DAYS', { infer: true }),
  minForAverage: config.get('REVIEW_MIN_FOR_AVERAGE', { infer: true }),
});

const DAY_MS = 24 * 3600 * 1000;

// Fin du délai pour écrire : un avis seul est publié à ce moment-là.
export const reviewDeadline = (completedAt: Date, settings: ReviewSettings) =>
  new Date(completedAt.getTime() + settings.windowDays * DAY_MS);

export const reviewReminderAt = (completedAt: Date, settings: ReviewSettings) =>
  new Date(completedAt.getTime() + settings.reminderDays * DAY_MS);

// Coordonnées et liens : les échanges passent par la plateforme (AVIS.md, « Commentaire »). Un numéro
// compte à partir de 8 chiffres, séparés ou non par des espaces, points, tirets ou parenthèses.
const PHONE = /(?:\+|00)?(?:\d[\s.\-()/]{0,3}){8,}/;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const LINK =
  /\b(?:https?:\/\/|www\.)|\b[a-z0-9-]+\.(?:com|net|org|bj|fr|io|me|info|biz|co|africa)\b/i;

export const containsContactDetails = (text: string) =>
  PHONE.test(text) || EMAIL.test(text) || LINK.test(text);

export const CONTACT_DETAILS_MESSAGE =
  'Retirez les coordonnées et les liens : les échanges passent par Dohoun.';

// Moyenne arrondie au dixième, seulement à partir du minimum d'avis (AVIS.md, « Note moyenne »).
export function averageOf(values: number[], minimum: number): number | null {
  if (values.length === 0 || values.length < minimum) return null;
  const sum = values.reduce((total, value) => total + value, 0);
  return Math.round((sum / values.length) * 10) / 10;
}

// Même règle à partir d'une somme SQL : évite de charger chaque note.
export function roundedAverage(sum: number, count: number, minimum: number): number | null {
  if (count === 0 || count < minimum) return null;
  return Math.round((sum / count) * 10) / 10;
}
