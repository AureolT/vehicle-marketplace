// @vitest-environment node
import type { ErrorEvent } from '@sentry/node';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sentry = vi.hoisted(() => ({ init: vi.fn(), captureException: vi.fn() }));
vi.mock('@sentry/node', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@sentry/node')>()),
  init: sentry.init,
  captureException: sentry.captureException,
}));

describe('suivi des erreurs du site', () => {
  beforeEach(() => {
    vi.resetModules();
    sentry.init.mockClear();
    sentry.captureException.mockClear();
  });

  it('reste éteint sans SENTRY_DSN', async () => {
    const { initErrorTracking, reportRouteError } = await import('./error-tracking');
    expect(initErrorTracking({ NODE_ENV: 'production' })).toBe(false);
    reportRouteError(new Error('rien'), { method: 'GET', routePath: '/', routeType: 'render' });
    expect(sentry.init).not.toHaveBeenCalled();
    expect(sentry.captureException).not.toHaveBeenCalled();
  });

  it('ne transmet que le modèle de la route, sans collecte de données personnelles', async () => {
    const { initErrorTracking, reportRouteError } = await import('./error-tracking');
    expect(
      initErrorTracking({
        NODE_ENV: 'production',
        SENTRY_DSN: 'https://cle@o1.ingest.de.sentry.io/1',
        APP_VERSION: '0.10.0',
      }),
    ).toBe(true);
    const options = sentry.init.mock.calls[0][0];
    expect(options).toMatchObject({
      environment: 'production',
      release: '0.10.0',
      defaultIntegrations: false,
      tracesSampleRate: 0,
      dataCollection: {
        userInfo: false,
        cookies: false,
        httpHeaders: false,
        urlQueryParams: false,
      },
    });

    const error = new Error('panne');
    reportRouteError(error, { method: 'GET', routePath: '/vehicules/[id]', routeType: 'render' });
    expect(sentry.captureException).toHaveBeenCalledWith(error, {
      tags: { source: 'site', method: 'GET', route: '/vehicules/[id]', routeType: 'render' },
    });
  });

  it('retire de l’événement la requête, le compte et le fil d’Ariane', async () => {
    const { scrubEvent } = await import('./error-tracking');
    const event = scrubEvent({
      type: undefined,
      message: 'Erreur',
      request: { url: 'https://dohoun.bj/compte/reservations/1?jeton=x', headers: { cookie: 'x' } },
      user: { ip_address: '197.234.1.1' },
      server_name: 'vps-1',
      breadcrumbs: [{ message: 'fetch /api/v1/users/me' }],
      contexts: { culture: { timezone: 'Africa/Porto-Novo' }, os: { name: 'Linux' } },
    } as ErrorEvent);
    expect(event).toEqual({
      type: undefined,
      message: 'Erreur',
      contexts: { os: { name: 'Linux' } },
    });
  });
});
