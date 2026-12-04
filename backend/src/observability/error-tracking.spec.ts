import type { ErrorEvent } from '@sentry/node';
import { describe, expect, it } from 'vitest';
import { initErrorTracking, reportError, scrubEvent } from './error-tracking.js';

describe('suivi des erreurs', () => {
  it('reste éteint sans SENTRY_DSN', () => {
    expect(initErrorTracking({ environment: 'test' })).toBe(false);
    expect(() => reportError(new Error('rien'))).not.toThrow();
  });

  it('retire de l’événement la requête, le compte et le fil d’Ariane', () => {
    const event = scrubEvent({
      type: undefined,
      message: 'Erreur',
      request: { url: 'https://dohoun.bj/api/v1/auth/login', cookies: { dohoun_session: 'x' } },
      user: { id: '1', email: 'aicha@example.com', ip_address: '197.234.1.1' },
      server_name: 'vps-1',
      breadcrumbs: [{ message: 'GET /api/v1/users/me' }],
      contexts: { culture: { timezone: 'Africa/Porto-Novo' }, os: { name: 'Linux' } },
      tags: { source: 'http' },
    } as ErrorEvent);
    expect(event).toEqual({
      type: undefined,
      message: 'Erreur',
      contexts: { os: { name: 'Linux' } },
      tags: { source: 'http' },
    });
  });
});
