import { familyOf } from './email-families.js';
import { renderNotificationEmail } from './email-template.js';
import { UnsubscribeTokens } from './unsubscribe-token.js';

describe('E-mails de notification', () => {
  it('met en forme le message en HTML échappé, avec sa version texte', () => {
    const email = renderNotificationEmail({
      firstName: 'Fifamè',
      title: 'Votre location commence demain',
      body: 'Remise <demain> à Cadjèhoun & Co.',
      url: 'https://dohoun.bj/compte/reservations/1?a=1&b=2',
      unsubscribe: {
        label: 'Ne plus recevoir les rappels',
        url: 'https://dohoun.bj/desinscription',
      },
    });
    expect(email.subject).toBe('Votre location commence demain');
    expect(email.html).toContain('Remise &lt;demain&gt; à Cadjèhoun &amp; Co.');
    expect(email.html).toContain('href="https://dohoun.bj/compte/reservations/1?a=1&amp;b=2"');
    expect(email.html).toContain('Ne plus recevoir les rappels');
    expect(email.text).toBe(
      [
        'Bonjour Fifamè,',
        'Remise <demain> à Cadjèhoun & Co.',
        'Ouvrir sur Dohoun : https://dohoun.bj/compte/reservations/1?a=1&b=2',
        'L’équipe Dohoun',
        'Ne plus recevoir les rappels : https://dohoun.bj/desinscription',
      ].join('\n\n'),
    );
  });

  it('range chaque notification dans une famille', () => {
    expect(familyOf('DEPARTURE_REMINDER')).toBe('REMINDERS');
    expect(familyOf('REVIEW_REMINDER')).toBe('REMINDERS');
    expect(familyOf('REVIEW_PUBLISHED')).toBe('REVIEWS');
    expect(familyOf('RETURN_INSPECTION_REMINDER')).toBe('INSPECTIONS');
    expect(familyOf('BOOKING_PAID')).toBe('PAYMENTS');
  });

  it('signe un lien de désinscription propre au compte et à la famille', () => {
    const tokens = new UnsubscribeTokens('un-secret-de-test-assez-long-pour-hmac');
    const userId = '0193a000-0000-7000-8000-000000000001';
    const token = tokens.sign(userId, 'REMINDERS');
    expect(tokens.verify(token)).toEqual({ userId, family: 'REMINDERS' });
    expect(tokens.verify(token.replace('REMINDERS', 'REVIEWS'))).toBeNull();
    expect(new UnsubscribeTokens('un-autre-secret-de-test-assez-long').verify(token)).toBeNull();
    expect(tokens.verify(`${token}.extra`)).toBeNull();
  });
});
