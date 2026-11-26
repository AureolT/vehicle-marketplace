import { describe, expect, it } from 'vitest';
import { safeRedirect, toFormErrors } from './errors';

describe('toFormErrors', () => {
  it('range les erreurs de validation sous les bons champs', () => {
    const result = toFormErrors(
      {
        statusCode: 400,
        error: 'Bad Request',
        message: ['phone: numéro de mobile invalide', 'password: 8 caractères minimum'],
      },
      ['phone', 'password'],
    );
    expect(result).toEqual({
      form: undefined,
      fields: { phone: 'Numéro de mobile invalide', password: '8 caractères minimum' },
    });
  });

  it('garde en message général une erreur sans champ connu', () => {
    expect(toFormErrors({ message: 'Numéro ou mot de passe incorrect.' }, ['phone'])).toEqual({
      form: 'Numéro ou mot de passe incorrect.',
      fields: {},
    });
  });

  it('signale un problème de réseau quand la réponse est illisible', () => {
    expect(toFormErrors(undefined).form).toMatch(/Connexion impossible/);
  });
});

describe('safeRedirect', () => {
  it('accepte un chemin interne', () => {
    expect(safeRedirect('/compte/agences')).toBe('/compte/agences');
  });

  it.each([['https://pirate.example'], ['//pirate.example'], [null]])(
    'refuse %s et renvoie la page par défaut',
    (target) => {
      expect(safeRedirect(target)).toBe('/compte');
    },
  );
});
