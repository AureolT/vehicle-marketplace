import { departureOf, newBookingReference, responseDeadline } from './booking-rules.js';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

describe('règles des réservations', () => {
  it('place le départ à minuit, heure du Bénin', () => {
    expect(departureOf(day('2026-12-12')).toISOString()).toBe('2026-12-11T23:00:00.000Z');
  });

  it('suit le fuseau du pays', () => {
    expect(departureOf(day('2026-12-12'), 'UTC').toISOString()).toBe('2026-12-12T00:00:00.000Z');
    expect(departureOf(day('2026-07-01'), 'Europe/Paris').toISOString()).toBe(
      '2026-06-30T22:00:00.000Z',
    );
  });

  it('laisse 24 h pour répondre quand le départ est loin', () => {
    const now = new Date('2026-12-01T10:30:00.000Z');
    expect(responseDeadline(now, departureOf(day('2026-12-12'))).toISOString()).toBe(
      '2026-12-02T10:30:00.000Z',
    );
  });

  it('ramène le délai de réponse au départ quand il arrive plus tôt', () => {
    const now = new Date('2026-12-11T15:00:00.000Z');
    expect(responseDeadline(now, departureOf(day('2026-12-12'))).toISOString()).toBe(
      '2026-12-11T23:00:00.000Z',
    );
  });

  it('génère une référence lisible, sans lettres ambiguës', () => {
    const references = new Set(Array.from({ length: 200 }, newBookingReference));
    expect(references.size).toBe(200);
    for (const reference of references) {
      expect(reference).toMatch(/^DH-[0-9A-HJKMNP-TV-Z]{8}$/);
    }
  });
});
