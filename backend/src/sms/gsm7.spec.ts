import { toGsm7 } from './gsm7.js';

describe('toGsm7', () => {
  it('garde un message déjà dans l’alphabet GSM, accents é, è, à et ù compris', () => {
    expect(toGsm7('Votre réservation à Cotonou est validée, où êtes-vous ?')).toEqual({
      text: 'Votre réservation à Cotonou est validée, où etes-vous ?',
      unicode: false,
    });
  });

  it('ramène la typographie française et les accents absents à leur équivalent', () => {
    expect(toGsm7('Agence « Bénin Auto » : reçu, à bientôt… l’équipe')).toEqual({
      text: 'Agence " Bénin Auto " : recu, à bientot... l\'équipe',
      unicode: false,
    });
  });

  it('passe en Unicode pour un caractère sans équivalent', () => {
    expect(toGsm7('Merci 🙏')).toEqual({ text: 'Merci 🙏', unicode: true });
  });
});
