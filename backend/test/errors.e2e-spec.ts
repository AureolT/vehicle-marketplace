import { Body, Controller, type INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { z } from 'zod';
import { AppModule } from '../src/app.module.js';
import { Public } from '../src/auth/auth.decorators.js';
import { errorResponseSchema } from '../src/common/http/error-response.schema.js';
import { configureApp } from '../src/configure-app.js';

const probeSchema = z.object({
  phone: z.string().regex(/^\+[1-9][0-9]{7,14}$/, 'numéro au format international attendu'),
  age: z.number().int().min(18, 'âge minimum : 18 ans'),
});

@Public()
@Controller('validation-probe')
class ValidationProbeController {
  @Post()
  create(@Body({ schema: probeSchema }) body: z.infer<typeof probeSchema>) {
    return body;
  }
}

describe('Format des erreurs et validation (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ValidationProbeController],
    }).compile();
    app = configureApp(moduleRef.createNestApplication()) as INestApplication<App>;
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('renvoie une route inconnue au format ErrorResponse', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/route-inexistante').expect(404);
    expect(errorResponseSchema.safeParse(res.body).success).toBe(true);
    expect(res.body).toMatchObject({ statusCode: 404, error: 'Not Found' });
  });

  it('refuse un corps invalide avec la liste des erreurs par champ', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/validation-probe')
      .send({ phone: '97000000', age: 16 })
      .expect(400);
    expect(errorResponseSchema.safeParse(res.body).success).toBe(true);
    expect(res.body).toEqual({
      statusCode: 400,
      error: 'Bad Request',
      message: ['phone: numéro au format international attendu', 'age: âge minimum : 18 ans'],
    });
  });

  it('accepte un corps valide', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/validation-probe')
      .send({ phone: '+2290197000000', age: 30 })
      .expect(201);
    expect(res.body).toEqual({ phone: '+2290197000000', age: 30 });
  });
});
