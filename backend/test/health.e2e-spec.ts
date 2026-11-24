import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaPg } from '@prisma/adapter-pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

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

    it('répond 200 avec la base de données « up »', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
      expect(res.body).toMatchObject({
        status: 'ok',
        info: { database: { status: 'up' } },
        error: {},
      });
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
        info: {},
        error: { database: { status: 'down' } },
        details: { database: { status: 'down' } },
      });
    });

    it("ne divulgue aucun détail interne (hôte, message d'erreur)", async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/health').expect(503);
      const body = JSON.stringify(res.body);
      expect(body).not.toContain('127.0.0.1');
      expect(body).not.toContain('message');
    });
  });
});
