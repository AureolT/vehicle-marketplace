import { describe, expect, it } from 'vitest';
import { buildCsp, originOf } from './csp';

const directives = (csp: string) =>
  Object.fromEntries(
    csp.split('; ').map((directive) => {
      const [name, ...values] = directive.split(' ');
      return [name, values.join(' ')];
    }),
  );

describe('buildCsp', () => {
  it('ferme tout ce qui ne vient pas du site, hors images du stockage', () => {
    const policy = directives(
      buildCsp({ development: false, filesOrigin: 'https://fichiers.exemple.net/bucket/cle?x=1' }),
    );
    expect(policy).toMatchObject({
      'default-src': "'self'",
      'script-src': "'self' 'unsafe-inline'",
      'img-src': "'self' blob: data: https://fichiers.exemple.net",
      'connect-src': "'self'",
      'object-src': "'none'",
      'base-uri': "'self'",
      'form-action': "'self'",
      'frame-ancestors': "'none'",
    });
  });

  it('permet l’évaluation du rechargement à chaud en développement seulement', () => {
    expect(directives(buildCsp({ development: true }))['script-src']).toBe(
      "'self' 'unsafe-inline' 'unsafe-eval'",
    );
  });

  it('ignore une origine de stockage absente ou invalide', () => {
    for (const filesOrigin of [undefined, '', 'pas une url', 'javascript:alert(1)']) {
      expect(directives(buildCsp({ development: false, filesOrigin }))['img-src']).toBe(
        "'self' blob: data:",
      );
    }
  });
});

describe('originOf', () => {
  it('garde le protocole, l’hôte et le port', () => {
    expect(originOf('http://127.0.0.1:9000/vehicle-marketplace-local/a.jpg')).toBe(
      'http://127.0.0.1:9000',
    );
  });
});
