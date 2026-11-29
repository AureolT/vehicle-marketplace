import { photoSetProblem } from './photo-rules.js';

describe('photos obligatoires', () => {
  it('exige l’avant, l’arrière, un côté et l’intérieur', () => {
    expect(photoSetProblem(['FRONT', 'BACK', 'SIDE', 'INTERIOR'])).toBeNull();
    expect(photoSetProblem(['FRONT', 'SIDE', 'OTHER', 'OTHER'])).toBe(
      'photos manquantes : l’arrière, l’intérieur',
    );
  });

  it('signale toutes les vues manquantes d’une annonce sans photo', () => {
    expect(photoSetProblem([])).toBe(
      'photos manquantes : l’avant, l’arrière, un côté, l’intérieur',
    );
  });
});
