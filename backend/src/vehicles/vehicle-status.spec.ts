import { canTransition, needsNewReview, normalizeRegistration } from './vehicle-status.js';

describe('cycle de vie d’une annonce', () => {
  it('ne publie qu’après examen', () => {
    expect(canTransition('DRAFT', 'IN_REVIEW')).toBe(true);
    expect(canTransition('DRAFT', 'PUBLISHED')).toBe(false);
    expect(canTransition('IN_REVIEW', 'PUBLISHED')).toBe(true);
  });

  it('suspend une annonce publiée et permet de la republier', () => {
    expect(canTransition('PUBLISHED', 'SUSPENDED')).toBe(true);
    expect(canTransition('SUSPENDED', 'PUBLISHED')).toBe(true);
  });

  it('ne fait jamais revenir une annonce archivée', () => {
    for (const status of ['DRAFT', 'IN_REVIEW', 'PUBLISHED', 'SUSPENDED'] as const) {
      expect(canTransition('ARCHIVED', status)).toBe(false);
    }
  });

  it('impose un nouvel examen seulement si l’immatriculation d’une annonce publiée change', () => {
    expect(needsNewReview('PUBLISHED', ['registrationNumber'])).toBe(true);
    expect(needsNewReview('PUBLISHED', ['dailyPrice', 'description'])).toBe(false);
    expect(needsNewReview('DRAFT', ['registrationNumber'])).toBe(false);
  });

  it('écrit l’immatriculation en majuscules, sans espaces superflus', () => {
    expect(normalizeRegistration('  ab 1234  rb ')).toBe('AB 1234 RB');
  });
});
