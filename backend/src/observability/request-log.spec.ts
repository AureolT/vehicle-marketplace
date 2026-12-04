import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import { requestLogEntry } from './request-log.js';

describe('journal des requêtes', () => {
  it('garde la méthode, le chemin sans la chaîne de requête, le statut et la durée', () => {
    const startedAt = process.hrtime.bigint() - 12_345_678n;
    const entry = requestLogEntry(
      {
        method: 'GET',
        originalUrl: '/api/v1/admin/users?search=aicha%40example.com',
        url: '/users',
        ip: '197.234.1.1',
        headers: { 'user-agent': 'Mozilla', cookie: 'dohoun_session=x' },
      } as unknown as Request,
      200,
      startedAt,
    );
    expect(entry).toEqual({
      method: 'GET',
      path: '/api/v1/admin/users',
      status: 200,
      durationMs: expect.any(Number) as number,
    });
    expect(entry.durationMs).toBeGreaterThanOrEqual(12.3);
    expect(JSON.stringify(entry)).not.toMatch(/aicha|197\.234|Mozilla|dohoun_session/);
  });
});
