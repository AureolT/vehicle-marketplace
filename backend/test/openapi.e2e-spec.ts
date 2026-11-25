import SwaggerParser from '@apidevtools/swagger-parser';
import { type INestApplication, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import type { OpenAPIObject } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/configure-app.js';

interface ExpressLayer {
  route?: { path: string; methods: Record<string, boolean> };
}

function registeredRoutes(app: INestApplication): { method: string; path: string }[] {
  const express = app.getHttpAdapter().getInstance() as { router: { stack: ExpressLayer[] } };
  return express.router.stack
    .flatMap((layer) =>
      layer.route
        ? Object.keys(layer.route.methods).map((method) => ({
            method,
            path: layer.route!.path.replace(/:(\w+)/g, '{$1}'),
          }))
        : [],
    )
    .filter(({ path }) => !path.startsWith('/api/docs'));
}

describe('Documentation OpenAPI (e2e)', () => {
  let app: INestApplication<App>;
  let spec: OpenAPIObject;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
    spec = (await request(app.getHttpServer()).get('/api/docs-json').expect(200)).body;
  });

  afterAll(async () => {
    await app.close();
  });

  it("sert l'interface Swagger sur /api/docs", async () => {
    const res = await request(app.getHttpServer()).get('/api/docs').expect(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
  });

  it('publie une spécification OpenAPI 3 valide', async () => {
    expect(spec.openapi).toMatch(/^3\./);
    await expect(SwaggerParser.validate(structuredClone(spec) as never)).resolves.toBeDefined();
  });

  it('documente chaque route avec un résumé et au moins une réponse', () => {
    const routes = registeredRoutes(app);
    expect(routes.length).toBeGreaterThan(0);

    const undocumented = routes.filter(({ method, path }) => {
      const operation = spec.paths[path]?.[method as 'get'];
      return !operation?.summary || Object.keys(operation.responses ?? {}).length === 0;
    });
    expect(undocumented).toEqual([]);
  });

  it('documente chaque paramètre de chemin', () => {
    const missing = registeredRoutes(app).flatMap(({ method, path }) => {
      const documented = new Set(
        (spec.paths[path]?.[method as 'get']?.parameters ?? [])
          .filter((param) => 'in' in param && param.in === 'path')
          .map((param) => ('name' in param ? param.name : '')),
      );
      return [...path.matchAll(/\{(\w+)\}/g)]
        .map(([, name]) => name)
        .filter((name) => !documented.has(name as string))
        .map((name) => `${method.toUpperCase()} ${path} : ${name}`);
    });
    expect(missing).toEqual([]);
  });

  it('documente les paramètres de la liste des comptes', () => {
    const names = (spec.paths['/api/v1/admin/users']?.get?.parameters ?? []).map((param) =>
      'name' in param ? param.name : '',
    );
    expect(names).toEqual(expect.arrayContaining(['limit', 'cursor', 'search']));
  });

  it("publie le format d'erreur commun", () => {
    expect(spec.components?.schemas?.ErrorResponse).toMatchObject({
      type: 'object',
      required: ['statusCode', 'error', 'message'],
    });
  });
});

describe('Documentation OpenAPI désactivée (e2e)', () => {
  @Module({
    imports: [
      ConfigModule.forRoot({ ignoreEnvFile: true, load: [() => ({ SWAGGER_ENABLED: false })] }),
    ],
  })
  class SwaggerDisabledModule {}

  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [SwaggerDisabledModule],
    }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it("n'expose ni l'interface ni la spécification quand SWAGGER_ENABLED=false", async () => {
    await request(app.getHttpServer()).get('/api/docs').expect(404);
    await request(app.getHttpServer()).get('/api/docs-json').expect(404);
  });
});
