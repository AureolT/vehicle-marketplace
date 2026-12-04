import { expect, test } from '../support/fixtures.ts';

test('le site envoie les en-têtes de sécurité HTTP', async ({ request }) => {
  const response = await request.get('/connexion');
  expect(response.status()).toBe(200);
  const headers = response.headers();
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  const csp = headers['content-security-policy'];
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("connect-src 'self'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(headers['x-powered-by']).toBeUndefined();
});

test('la politique de contenu laisse les pages s’hydrater sans violation', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && /Content Security Policy/i.test(message.text())) {
      violations.push(message.text());
    }
  });
  for (const path of ['/', '/recherche', '/connexion', '/inscription']) {
    await page.goto(path);
    await expect(page.locator('body')).toBeVisible();
    await page.waitForLoadState('networkidle');
  }
  expect(violations).toEqual([]);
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

test('le site reste hors des moteurs de recherche pendant la bêta', async ({ request }) => {
  const page = await request.get('/');
  expect(page.headers()['x-robots-tag']).toBe('noindex, nofollow');
  const robots = await request.get('/robots.txt');
  expect(robots.status()).toBe(200);
  expect(robots.headers()['content-type']).toContain('text/plain');
  expect(await robots.text()).toBe('User-agent: *\nDisallow: /\n');
});
