import {
  depositSettlement,
  departureWindow,
  includedKm,
  missingViews,
  notProvidedFrom,
  reminderBefore,
  reminderDue,
  rentalEndOf,
  returnDeadline,
  returnResponseDeadline,
  returnWindow,
} from './inspection-rules.js';

const settings = {
  opensDaysBefore: 1,
  notProvidedAfterHour: 12,
  returnResponseHours: 48,
  returnDeadlineHours: 48,
};
// Location du 12 au 18 décembre : les dates sont stockées à minuit UTC.
const booking = {
  startsOn: new Date('2026-12-12T00:00:00.000Z'),
  endsOn: new Date('2026-12-18T00:00:00.000Z'),
};

describe('Règles des états des lieux', () => {
  it('ouvre l’état des lieux de départ la veille à minuit, heure du Bénin, jusqu’à la fin du dernier jour', () => {
    expect(departureWindow(booking, settings)).toEqual({
      opensAt: new Date('2026-12-10T23:00:00.000Z'),
      closesAt: new Date('2026-12-18T23:00:00.000Z'),
    });
    expect(departureWindow(booking, { opensDaysBefore: 0 }).opensAt).toEqual(
      new Date('2026-12-11T23:00:00.000Z'),
    );
  });

  it('permet de déclarer le véhicule non remis à midi le jour du départ', () => {
    expect(notProvidedFrom(booking.startsOn, settings)).toEqual(
      new Date('2026-12-12T11:00:00.000Z'),
    );
  });

  it('calcule la fin de la location, le délai de réponse et la clôture automatique', () => {
    expect(rentalEndOf(booking.endsOn)).toEqual(new Date('2026-12-18T23:00:00.000Z'));
    expect(returnResponseDeadline(new Date('2026-12-19T08:15:00.000Z'), settings)).toEqual(
      new Date('2026-12-21T08:15:00.000Z'),
    );
    expect(returnDeadline(booking.endsOn, settings)).toEqual(new Date('2026-12-20T23:00:00.000Z'));
  });

  it('prévient 24 h avant un délai, ou tout de suite s’il est proche', () => {
    const now = new Date('2026-12-19T08:00:00.000Z');
    expect(reminderBefore(new Date('2026-12-21T08:00:00.000Z'), now)).toEqual(
      new Date('2026-12-20T08:00:00.000Z'),
    );
    expect(reminderBefore(new Date('2026-12-19T20:00:00.000Z'), now)).toEqual(now);
  });

  it('ouvre l’état des lieux de retour au démarrage, jusqu’à la clôture automatique', () => {
    const startedAt = new Date('2026-12-12T08:30:00.000Z');
    expect(returnWindow({ ...booking, startedAt }, settings)).toEqual({
      opensAt: startedAt,
      closesAt: new Date('2026-12-20T23:00:00.000Z'),
    });
    expect(returnWindow({ ...booking, startedAt: null }, settings).opensAt).toEqual(
      new Date('2026-12-11T23:00:00.000Z'),
    );
  });

  it('dit si le rappel d’un délai est dû', () => {
    const deadline = new Date('2026-12-20T23:00:00.000Z');
    expect(reminderDue(deadline, new Date('2026-12-19T22:59:59.000Z'))).toBe(false);
    expect(reminderDue(deadline, new Date('2026-12-19T23:00:00.000Z'))).toBe(true);
  });

  it('compte les kilomètres inclus', () => {
    expect(includedKm(7, 200)).toBe(1400);
    expect(includedKm(7, null)).toBeNull();
  });

  it('partage la caution entre le locataire et la retenue', () => {
    expect(depositSettlement(100_000, 25_000)).toEqual({
      refundAmount: 75_000,
      retentionAmount: 25_000,
    });
    expect(depositSettlement(100_000, 0).refundAmount).toBe(100_000);
    expect(() => depositSettlement(100_000, 100_001)).toThrow(RangeError);
    expect(() => depositSettlement(100_000, -1)).toThrow(RangeError);
    expect(() => depositSettlement(100_000, 10.5)).toThrow(RangeError);
  });

  it('liste les vues obligatoires manquantes', () => {
    expect(missingViews(['FRONT', 'BACK', 'EXTRA'])).toEqual([
      'LEFT',
      'RIGHT',
      'DASHBOARD',
      'INTERIOR_FRONT',
      'INTERIOR_BACK',
      'TRUNK',
    ]);
    expect(
      missingViews([
        'FRONT',
        'BACK',
        'LEFT',
        'RIGHT',
        'DASHBOARD',
        'INTERIOR_FRONT',
        'INTERIOR_BACK',
        'TRUNK',
      ]),
    ).toEqual([]);
  });
});
