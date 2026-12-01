import { describe, expect, it } from 'vitest';
import { reservationHref, timeLeft } from './bookings';

describe('réservations', () => {
  const now = new Date('2026-12-01T10:00:00.000Z');

  it('affiche le temps restant avant une échéance', () => {
    expect(timeLeft('2026-12-01T10:12:00.000Z', now)).toBe('dans 12 min');
    expect(timeLeft('2026-12-01T15:20:00.000Z', now)).toBe('dans 5 h 20');
    expect(timeLeft('2026-12-02T09:00:00.000Z', now)).toBe('dans 23 h');
    expect(timeLeft('2026-12-05T10:00:00.000Z', now)).toBe('dans 4 jours');
    expect(timeLeft('2026-12-01T09:59:00.000Z', now)).toBeNull();
  });

  it('garde les dates et l’option chauffeur dans l’adresse du récapitulatif', () => {
    expect(
      reservationHref('abc', { startsOn: '2026-12-12', endsOn: '2026-12-18', withDriver: true }),
    ).toBe('/compte/reserver/abc?debut=2026-12-12&fin=2026-12-18&chauffeur=avec');
    expect(
      reservationHref('abc', { startsOn: '2026-12-12', endsOn: '2026-12-18', withDriver: false }),
    ).toBe('/compte/reserver/abc?debut=2026-12-12&fin=2026-12-18');
  });
});
