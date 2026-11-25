import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  type OpenAPIObject,
  type SchemaObject,
  SwaggerModule,
} from '@nestjs/swagger';
import type { z } from 'zod';
import { SESSION_COOKIE } from '../auth/auth.constants.js';
import { errorResponseSchema } from '../common/http/error-response.schema.js';

export const SWAGGER_PATH = 'api/docs';

// Composants publiés même si aucune route ne les référence encore.
const sharedSchemas: z.ZodType[] = [errorResponseSchema];

export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Dohoun API')
    .setDescription(
      'API REST de la plateforme de location de véhicules. Conventions : voir documentation/API_DOCUMENTATION.md.',
    )
    .setVersion('1')
    .addTag('Authentification', 'Inscription, connexion, sessions et mot de passe')
    .addTag('Profil', 'Profil, mot de passe et rôles de l’utilisateur connecté')
    .addTag('Agences', 'Comptes Agence : membres, rôles et invitations')
    .addTag('Administration', 'Gestion des comptes (rôle ADMIN)')
    .addTag('Santé', "État de l'API et de ses dépendances")
    .addCookieAuth(SESSION_COOKIE)
    .build();

  const document = SwaggerModule.createDocument(app, config);
  document.components = {
    ...document.components,
    schemas: { ...document.components?.schemas, ...namedDefinitions(sharedSchemas) },
  };
  return document;
}

function namedDefinitions(schemas: z.ZodType[]): Record<string, SchemaObject> {
  return Object.assign(
    {},
    ...schemas.map((schema) => {
      const converted = schema['~standard'].jsonSchema.output({ target: 'openapi-3.0' });
      return (converted.definitions ?? {}) as Record<string, SchemaObject>;
    }),
  );
}

export function setupSwagger(app: INestApplication): void {
  SwaggerModule.setup(SWAGGER_PATH, app, () => createOpenApiDocument(app), {
    jsonDocumentUrl: `${SWAGGER_PATH}-json`,
    yamlDocumentUrl: `${SWAGGER_PATH}-yaml`,
  });
}
