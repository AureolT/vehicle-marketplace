import { documentProblem, expectedFilePurpose } from './verification.policy.js';

describe('pièces attendues', () => {
  it('exige recto, verso et selfie pour une carte d’identité', () => {
    expect(documentProblem('NATIONAL_ID_CARD', ['FRONT', 'BACK', 'SELFIE'])).toBeNull();
    expect(documentProblem('NATIONAL_ID_CARD', ['FRONT', 'SELFIE'])).toBe(
      'pièces manquantes : BACK',
    );
  });

  it('se contente de la page photo et du selfie pour un passeport', () => {
    expect(documentProblem('PASSPORT', ['FRONT', 'SELFIE'])).toBeNull();
    expect(documentProblem('PASSPORT', ['FRONT', 'BACK', 'SELFIE'])).toBe(
      'pièce non attendue : BACK',
    );
  });

  it('rend le verso facultatif pour un permis international', () => {
    expect(documentProblem('INTERNATIONAL_DRIVER_LICENSE', ['FRONT'])).toBeNull();
    expect(documentProblem('INTERNATIONAL_DRIVER_LICENSE', ['FRONT', 'BACK'])).toBeNull();
    expect(documentProblem('BENIN_DRIVER_LICENSE', ['FRONT'])).toBe('pièces manquantes : BACK');
  });

  it('exige le RCCM et l’IFU pour une agence, sans doublon', () => {
    expect(documentProblem('AGENCY', ['RCCM', 'IFU'])).toBeNull();
    expect(documentProblem('AGENCY', ['RCCM', 'RCCM'])).toBe(
      'une même pièce est fournie deux fois',
    );
  });

  it('associe chaque pièce à l’usage déclaré lors de l’envoi du fichier', () => {
    expect(expectedFilePurpose('IDENTITY', 'FRONT')).toBe('IDENTITY_DOCUMENT');
    expect(expectedFilePurpose('IDENTITY', 'SELFIE')).toBe('SELFIE');
    expect(expectedFilePurpose('DRIVER_LICENSE', 'BACK')).toBe('DRIVER_LICENSE');
    expect(expectedFilePurpose('AGENCY', 'IFU')).toBe('AGENCY_DOCUMENT');
  });

  it('exige carte grise, assurance et visite technique pour un véhicule, procuration facultative', () => {
    expect(
      documentProblem('VEHICLE', ['REGISTRATION_CERTIFICATE', 'INSURANCE', 'TECHNICAL_INSPECTION']),
    ).toBeNull();
    expect(
      documentProblem('VEHICLE', [
        'REGISTRATION_CERTIFICATE',
        'INSURANCE',
        'TECHNICAL_INSPECTION',
        'POWER_OF_ATTORNEY',
      ]),
    ).toBeNull();
    expect(documentProblem('VEHICLE', ['REGISTRATION_CERTIFICATE', 'INSURANCE'])).toBe(
      'pièces manquantes : TECHNICAL_INSPECTION',
    );
    expect(expectedFilePurpose('VEHICLE', 'INSURANCE')).toBe('VEHICLE_DOCUMENT');
  });
});
