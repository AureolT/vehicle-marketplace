import {
  averageOf,
  containsContactDetails,
  reviewDeadline,
  reviewReminderAt,
  roundedAverage,
} from './review-rules.js';

const settings = { windowDays: 14, reminderDays: 7, minForAverage: 3 };

describe('Règles des avis', () => {
  it('ouvre l’écriture 14 jours après la fin, avec un rappel au 7e jour', () => {
    const completedAt = new Date('2026-12-18T16:00:00.000Z');
    expect(reviewDeadline(completedAt, settings).toISOString()).toBe('2027-01-01T16:00:00.000Z');
    expect(reviewReminderAt(completedAt, settings).toISOString()).toBe('2026-12-25T16:00:00.000Z');
  });

  it.each([
    'Appelez-moi au 01 97 55 00 00',
    'Mon numéro : +229 0197550000',
    'joignable au 97.55.00.00',
    'écrivez à koffi.mensah@example.com',
    'voir https://exemple.bj/location',
    'sur www.ma-voiture.com',
    'réservez sur autolocation.bj',
  ])('repère les coordonnées et les liens : %s', (text) => {
    expect(containsContactDetails(text)).toBe(true);
  });

  it.each([
    'Véhicule propre, remise à l’heure, très bon contact.',
    'Rendu avec 1 186 km de plus, plein fait.',
    'Location du 12 au 18 décembre 2026, 7 jours.',
    'Note : 5/5. Merci !',
  ])('accepte un commentaire ordinaire : %s', (text) => {
    expect(containsContactDetails(text)).toBe(false);
  });

  it('calcule la moyenne au dixième à partir du minimum d’avis', () => {
    expect(averageOf([5, 4], 3)).toBeNull();
    expect(averageOf([], 1)).toBeNull();
    expect(averageOf([5, 4, 5], 3)).toBe(4.7);
    expect(averageOf([5, 5, 4, 4], 3)).toBe(4.5);
  });

  it('applique la même règle à une somme', () => {
    expect(roundedAverage(9, 2, 3)).toBeNull();
    expect(roundedAverage(0, 0, 0)).toBeNull();
    expect(roundedAverage(14, 3, 3)).toBe(4.7);
  });
});
