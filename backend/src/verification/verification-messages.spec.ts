import { decisionNotification } from './verification-messages.js';

const decision = {
  applicantId: '0196a0f8-0000-7000-8000-000000000001',
  rejectionReason: null,
  reviewerNote: null,
  agency: null,
};

describe('messages de décision', () => {
  it('accorde le message au genre de la pièce', () => {
    expect(
      decisionNotification({
        ...decision,
        kind: 'DRIVER_LICENSE',
        status: 'REJECTED',
        rejectionReason: 'EXPIRED',
      }).body,
    ).toBe(
      'Votre permis de conduire n’a pas pu être validé. Motif : pièce expirée. Vous pouvez envoyer une nouvelle pièce.',
    );
    expect(
      decisionNotification({
        ...decision,
        kind: 'IDENTITY',
        status: 'REJECTED',
        rejectionReason: 'INCOMPLETE',
      }).body,
    ).toMatch(/^Votre pièce d’identité n’a pas pu être validée\./);
  });

  it('renvoie vers la bonne page du site', () => {
    expect(
      decisionNotification({ ...decision, kind: 'DRIVER_LICENSE', status: 'APPROVED' }),
    ).toMatchObject({
      type: 'VERIFICATION_APPROVED',
      title: 'Permis de conduire vérifié',
      link: '/compte/verification#permis',
    });
  });
});
