import { localToday, rentalDays, rentalWindowProblem } from './rental-calendar.js';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const settings = { minRentalDays: 2, maxRentalDays: 30, noticeDays: 1 };

describe('calendrier de location', () => {
  it('prend la date du jour à l’heure du Bénin, même tard le soir en UTC', () => {
    expect(localToday(new Date('2026-11-30T23:30:00.000Z'))).toEqual(day('2026-12-01'));
    expect(localToday(new Date('2026-11-30T22:59:00.000Z'))).toEqual(day('2026-11-30'));
  });

  it('compte les jours de location bornes comprises', () => {
    expect(rentalDays(day('2026-12-03'), day('2026-12-05'))).toBe(3);
    expect(rentalDays(day('2026-12-03'), day('2026-12-03'))).toBe(1);
  });

  it('applique le préavis', () => {
    const today = day('2026-12-01');
    expect(rentalWindowProblem(settings, day('2026-12-01'), day('2026-12-04'), today)).toBe(
      'la location doit commencer au plus tôt le 2026-12-02 (préavis de 1 jour)',
    );
    expect(rentalWindowProblem(settings, day('2026-12-02'), day('2026-12-04'), today)).toBeNull();
    expect(
      rentalWindowProblem(
        { ...settings, noticeDays: 0 },
        day('2026-11-30'),
        day('2026-12-02'),
        today,
      ),
    ).toBe('la location ne peut pas commencer dans le passé');
  });

  it('applique la durée minimale et maximale', () => {
    const today = day('2026-12-01');
    expect(rentalWindowProblem(settings, day('2026-12-05'), day('2026-12-05'), today)).toBe(
      '2 jours de location au minimum',
    );
    expect(rentalWindowProblem(settings, day('2026-12-05'), day('2027-01-05'), today)).toBe(
      '30 jours de location au maximum',
    );
    expect(rentalWindowProblem(settings, day('2026-12-06'), day('2026-12-05'), today)).toBe(
      'la date de fin précède la date de début',
    );
  });
});
