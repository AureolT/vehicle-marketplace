import {
  type ArgumentsHost,
  BadRequestException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import { errorResponseSchema } from './error-response.schema.js';
import { HttpExceptionFilter } from './http-exception.filter.js';

function setup() {
  const reply = vi.fn();
  const filter = new HttpExceptionFilter({ httpAdapter: { reply } } as unknown as HttpAdapterHost);
  const host = { switchToHttp: () => ({ getResponse: () => ({}) }) } as unknown as ArgumentsHost;
  const run = (exception: unknown) => {
    filter.catch(exception, host);
    const [, body, status] = reply.mock.calls.at(-1) as [unknown, unknown, number];
    return { body, status };
  };
  return { run };
}

describe('HttpExceptionFilter', () => {
  it('normalise une exception HTTP au format ErrorResponse', () => {
    const { body, status } = setup().run(new NotFoundException('Véhicule introuvable'));
    expect(status).toBe(404);
    expect(body).toEqual({ statusCode: 404, error: 'Not Found', message: 'Véhicule introuvable' });
    expect(errorResponseSchema.safeParse(body).success).toBe(true);
  });

  it('conserve la liste des messages de validation', () => {
    const { body } = setup().run(
      new BadRequestException(['phone invalide', 'password trop court']),
    );
    expect(body).toMatchObject({
      statusCode: 400,
      message: ['phone invalide', 'password trop court'],
    });
  });

  it('transmet le code stable d’une erreur métier', () => {
    const { body } = setup().run(
      new HttpException({ message: 'Confirmez votre e-mail.', code: 'EMAIL_NOT_VERIFIED' }, 403),
    );
    expect(body).toEqual({
      statusCode: 403,
      error: 'Forbidden',
      message: 'Confirmez votre e-mail.',
      code: 'EMAIL_NOT_VERIFIED',
    });
    expect(errorResponseSchema.safeParse(body).success).toBe(true);
  });

  it('complète une exception construite avec une simple chaîne', () => {
    const { body } = setup().run(new HttpException('Trop de requêtes', 429));
    expect(body).toEqual({
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Trop de requêtes',
    });
  });

  it('laisse intact un corps structuré sans message (health check)', () => {
    const health = {
      status: 'error',
      info: {},
      error: { database: { status: 'down' } },
      details: {},
    };
    const { body, status } = setup().run(new ServiceUnavailableException(health));
    expect(status).toBe(503);
    expect(body).toEqual(health);
  });

  it("masque les détails d'une erreur inattendue", () => {
    const { body, status } = setup().run(new Error('connexion à 10.0.0.5:5432 refusée'));
    expect(status).toBe(500);
    expect(body).toEqual({
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'Une erreur interne est survenue.',
    });
    expect(JSON.stringify(body)).not.toContain('10.0.0.5');
  });
});
