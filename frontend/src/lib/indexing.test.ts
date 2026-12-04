import { describe, expect, it } from 'vitest';
import { indexingAllowed, robotsTxt } from './indexing';

describe('indexation', () => {
  it('reste fermée tant que ALLOW_INDEXING ne vaut pas « true »', () => {
    expect(indexingAllowed(undefined)).toBe(false);
    expect(indexingAllowed('')).toBe(false);
    expect(indexingAllowed('false')).toBe(false);
    expect(indexingAllowed('1')).toBe(false);
    expect(indexingAllowed('true')).toBe(true);
  });

  it('ferme tout le site pendant la bêta', () => {
    expect(robotsTxt(false)).toBe('User-agent: *\nDisallow: /\n');
  });

  it('ouvre les pages publiques à l’ouverture, sans les pages privées', () => {
    const robots = robotsTxt(true);
    expect(robots).toContain('Allow: /\n');
    expect(robots).toContain('Disallow: /compte\n');
    expect(robots).toContain('Disallow: /inscription\n');
    expect(robots).not.toMatch(/Disallow: \/\n/);
  });
});
