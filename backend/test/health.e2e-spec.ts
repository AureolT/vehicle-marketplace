import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { REDIS } from '../src/redis/redis.constants.js';

async function createApp(
  override?: (builder: ReturnType<typeof Test.createTestingModule>) => void,
): Promise<INestApplication<App>> {
  const builder = Test.createTestingModule({ imports: [AppModule] });
  override?.(builder);
  const moduleRef = await builder.compile();
  const app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
  await app.init();
  return app;
}

describe('GET /api/v1/health (e2e)', () => {
  describe('avec PostgreSQL disponible', () => {
    let app: INestApplication<App>;

    beforeAll(async () => {
      app = await createApp();
    });

    afterAll(async () => {
      await app.close();
    });

    it('utilise la base de test, jamais la base de développement', async () => {
      const prisma = app.get(PrismaService);
      const [row] = await prisma.$queryRaw<{ db: string }[]>`SELECT current_database() AS db`;
      expect(row?.db).toBe('vehicle_marketplace_test');
    });

    it('répond 200 avec la base de données et Redis « up »', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
      expect(res.body).toMatchObject({
        status: 'ok',
        info: { database: { status: 'up' }, redis: { status: 'up' } },
        error: {},
      });
    });

    it('envoie les en-têtes de sécurité HTTP', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
      expect(res.headers).toMatchObject({
        'x-content-type-options': 'nosniff',
        'x-frame-options': 'SAMEORIGIN',
        'referrer-policy': 'no-referrer',
        'cross-origin-resource-policy': 'same-origin',
      });
      expect(res.headers['strict-transport-security']).toMatch(/max-age=\d+/);
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it("n'expose pas de route non versionnée", async () => {
      await request(app.getHttpServer()).get('/api/health').expect(404);
    });
  });

  describe('avec PostgreSQL injoignable', () => {
    let app: INestApplication<App>;
    let unreachable: PrismaClient;

    beforeAll(async () => {
      // Port 1 : aucune base n'y répond, la connexion échoue immédiatement.
      unreachable = new PrismaClient({
        adapter: new PrismaPg({ connectionString: 'postgresql://nobody:nothing@127.0.0.1:1/none' }),
      });
      app = await createApp((builder) => {
        builder.overrideProvider(PrismaService).useValue(unreachable);
      });
    });

    afterAll(async () => {
      await app.close();
      await unreachable.$disconnect();
    });

    it('répond 503 avec la base de données « down »', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health').expect(503);
      expect(res.body).toEqual({
        status: 'error',
        info: { redis: { status: 'up' } },
        error: { database: { status: 'down' } },
        details: { database: { status: 'down' }, redis: { status: 'up' } },
      });
    });

    it("ne divulgue aucun détail interne (hôte, message d'erreur)", async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health').expect(503);
      const body = JSON.stringify(res.body);
      expect(body).not.toContain('127.0.0.1');
      expect(body).not.toContain('message');
    });
  });

  describe('avec Redis injoignable', () => {
    let app: INestApplication<App>;

    beforeAll(async () => {
      const brokenRedis = {
        ping: () => Promise.reject(new Error('ECONNREFUSED 127.0.0.1:6379')),
        quit: () => Promise.resolve('OK'),
      };
      app = await createApp((builder) => {
        builder.overrideProvider(REDIS).useValue(brokenRedis);
      });
    });

    afterAll(async () => {
      await app.close();
    });

    it('répond 503 avec Redis « down » et la base « up »', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health').expect(503);
      expect(res.body).toEqual({
        status: 'error',
        info: { database: { status: 'up' } },
        error: { redis: { status: 'down' } },
        details: { database: { status: 'up' }, redis: { status: 'down' } },
      });
      expect(JSON.stringify(res.body)).not.toContain('ECONNREFUSED');
    });
  });
});
