import { expect, test } from '../support/fixtures.ts';

test('le site envoie les en-têtes de sécurité HTTP', async ({ request }) => {
  const response = await request.get('/connexion');
  expect(response.status()).toBe(200);
  const headers = response.headers();
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['x-powered-by']).toBeUndefined();
});

test('l’API relayée par le site garde ses propres protections', async ({ request }) => {
  const response = await request.get('/api/v1/health');
  expect(response.status()).toBe(200);
  expect(response.headers()['x-content-type-options']).toBe('nosniff');
});

test('Swagger n’est pas exposé hors développement', async ({ request }) => {
  const response = await request.get('/api/docs');
  expect(response.status()).toBe(404);
});
