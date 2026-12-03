import { atLocalHour, type ReminderBooking, reminderDue } from './reminder-rules.js';

const settings = { responseHours: 6, paymentHours: 3, departureHour: 18, returnHour: 8 };
const at = (iso: string) => new Date(iso);

// Exemple de CU-NOT-01 : demande du 9 décembre à 10 h (heure du Bénin, UTC+1) pour le 12 au 18.
const booking = (patch: Partial<ReminderBooking>): ReminderBooking => ({
  status: 'PENDING',
  createdAt: at('2026-12-09T09:00:00Z'),
  respondBy: at('2026-12-10T09:00:00Z'),
  respondedAt: null,
  payBy: null,
  paidAt: null,
  startedAt: null,
  startsOn: at('2026-12-12T00:00:00Z'),
  endsOn: at('2026-12-18T00:00:00Z'),
  ...patch,
});

describe('Rappels de la réservation', () => {
  it('calcule une heure du Bénin', () => {
    expect(atLocalHour(at('2026-12-11T00:00:00Z'), 18).toISOString()).toBe(
      '2026-12-11T17:00:00.000Z',
    );
    expect(atLocalHour(at('2026-12-12T00:00:00Z'), 0).toISOString()).toBe(
      '2026-12-11T23:00:00.000Z',
    );
  });

  it('relance le loueur 6 h avant l’expiration d’une demande sans réponse', () => {
    const pending = booking({});
    expect(reminderDue('RESPONSE', pending, settings, at('2026-12-10T02:59:00Z'))).toBe(false);
    expect(reminderDue('RESPONSE', pending, settings, at('2026-12-10T03:00:00Z'))).toBe(true);
    expect(reminderDue('RESPONSE', pending, settings, at('2026-12-10T09:00:00Z'))).toBe(false);
    const answered = booking({ status: 'ACCEPTED' });
    expect(reminderDue('RESPONSE', answered, settings, at('2026-12-10T04:00:00Z'))).toBe(false);
    const late = booking({ createdAt: at('2026-12-10T05:00:00Z') });
    expect(reminderDue('RESPONSE', late, settings, at('2026-12-10T06:00:00Z'))).toBe(false);
  });

  it('relance le locataire 3 h avant la fin du délai de paiement', () => {
    const accepted = booking({
      status: 'ACCEPTED',
      respondedAt: at('2026-12-10T05:00:00Z'),
      payBy: at('2026-12-10T17:00:00Z'),
    });
    expect(reminderDue('PAYMENT', accepted, settings, at('2026-12-10T14:00:00Z'))).toBe(true);
    expect(reminderDue('PAYMENT', accepted, settings, at('2026-12-10T13:59:00Z'))).toBe(false);
    const short = { ...accepted, respondedAt: at('2026-12-10T15:00:00Z') };
    expect(reminderDue('PAYMENT', short, settings, at('2026-12-10T16:00:00Z'))).toBe(false);
  });

  it('prévient la veille du départ à 18 h, si la réservation est payée avant', () => {
    const paid = booking({ status: 'CONFIRMED', paidAt: at('2026-12-10T12:00:00Z') });
    expect(reminderDue('DEPARTURE', paid, settings, at('2026-12-11T16:59:00Z'))).toBe(false);
    expect(reminderDue('DEPARTURE', paid, settings, at('2026-12-11T17:00:00Z'))).toBe(true);
    expect(reminderDue('DEPARTURE', paid, settings, at('2026-12-11T23:00:00Z'))).toBe(false);
    const latePaid = { ...paid, paidAt: at('2026-12-11T19:00:00Z') };
    expect(reminderDue('DEPARTURE', latePaid, settings, at('2026-12-11T20:00:00Z'))).toBe(false);
    const cancelled = { ...paid, status: 'CANCELLED' };
    expect(reminderDue('DEPARTURE', cancelled, settings, at('2026-12-11T18:00:00Z'))).toBe(false);
  });

  it('prévient le dernier jour à 8 h, location en cours', () => {
    const started = booking({ status: 'IN_PROGRESS', startedAt: at('2026-12-12T08:00:00Z') });
    expect(reminderDue('RETURN', started, settings, at('2026-12-18T06:59:00Z'))).toBe(false);
    expect(reminderDue('RETURN', started, settings, at('2026-12-18T07:00:00Z'))).toBe(true);
    expect(reminderDue('RETURN', started, settings, at('2026-12-18T22:59:00Z'))).toBe(true);
    expect(reminderDue('RETURN', started, settings, at('2026-12-18T23:00:00Z'))).toBe(false);
  });
});
