import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.schema.js';
import type { ReminderKind } from '../generated/prisma/client.js';
import { addDays, CALENDAR_POLICY } from '../vehicles/rental-calendar.js';

export type BookingReminderKind = Extract<
  ReminderKind,
  'RESPONSE' | 'PAYMENT' | 'DEPARTURE' | 'RETURN'
>;

export interface ReminderSettings {
  responseHours: number;
  paymentHours: number;
  departureHour: number;
  returnHour: number;
}

export const reminderSettings = (config: ConfigService<Env, true>): ReminderSettings => ({
  responseHours: config.get('BOOKING_RESPONSE_REMINDER_HOURS', { infer: true }),
  paymentHours: config.get('PAYMENT_REMINDER_HOURS', { infer: true }),
  departureHour: config.get('DEPARTURE_REMINDER_HOUR', { infer: true }),
  returnHour: config.get('RETURN_REMINDER_HOUR', { infer: true }),
});

const HOUR_MS = 3600 * 1000;

// Instant où il est `hour` heures, heure du pays, le jour calendaire `day` (minuit UTC).
export function atLocalHour(
  day: Date,
  hour: number,
  timeZone: string = CALENDAR_POLICY.timeZone,
): Date {
  const guess = new Date(day.getTime() + hour * HOUR_MS);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(guess)
      .map(({ type, value }) => [type, value]),
  );
  const local = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
  );
  return new Date(guess.getTime() - (local - guess.getTime()));
}

export interface ReminderBooking {
  status: string;
  createdAt: Date;
  respondBy: Date;
  respondedAt: Date | null;
  payBy: Date | null;
  paidAt: Date | null;
  startedAt: Date | null;
  startsOn: Date;
  endsOn: Date;
}

interface Window {
  status: string;
  from: Date;
  until: Date;
  // L'étape qui ouvre l'échéance est arrivée avant le rappel : sinon il n'a pas de sens (variante C).
  since: Date | null;
}

function windowOf(
  kind: BookingReminderKind,
  booking: ReminderBooking,
  settings: ReminderSettings,
): Window | null {
  switch (kind) {
    case 'RESPONSE':
      return {
        status: 'PENDING',
        from: new Date(booking.respondBy.getTime() - settings.responseHours * HOUR_MS),
        until: booking.respondBy,
        since: booking.createdAt,
      };
    case 'PAYMENT':
      if (!booking.payBy) return null;
      return {
        status: 'ACCEPTED',
        from: new Date(booking.payBy.getTime() - settings.paymentHours * HOUR_MS),
        until: booking.payBy,
        since: booking.respondedAt,
      };
    case 'DEPARTURE':
      return {
        status: 'CONFIRMED',
        from: atLocalHour(addDays(booking.startsOn, -1), settings.departureHour),
        until: atLocalHour(booking.startsOn, 0),
        since: booking.paidAt,
      };
    case 'RETURN':
      return {
        status: 'IN_PROGRESS',
        from: atLocalHour(booking.endsOn, settings.returnHour),
        until: atLocalHour(addDays(booking.endsOn, 1), 0),
        since: booking.startedAt,
      };
  }
}

// Le rappel est dû : réservation au bon statut, dans la fenêtre, et l'étape précédente faite avant
// l'heure du rappel.
export function reminderDue(
  kind: BookingReminderKind,
  booking: ReminderBooking,
  settings: ReminderSettings,
  now: Date,
): boolean {
  const window = windowOf(kind, booking, settings);
  return (
    window !== null &&
    booking.status === window.status &&
    window.since !== null &&
    window.since <= window.from &&
    now >= window.from &&
    now < window.until
  );
}
