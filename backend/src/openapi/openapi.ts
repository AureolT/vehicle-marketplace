import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  type OpenAPIObject,
  type SchemaObject,
  SwaggerModule,
} from '@nestjs/swagger';
import type { z } from 'zod';
import { errorResponseSchema } from '../common/http/error-response.schema.js';

export const SWAGGER_PATH = 'api/docs';

// Composants publiés même si aucune route ne les référence encore.
const sharedSchemas: z.ZodType[] = [errorResponseSchema];

export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Vehicle Marketplace API')
    .setDescription(
      'API REST de la plateforme de location de véhicules. Conventions : voir documentation/API_DOCUMENTATION.md.',
    )
    .setVersion('1')
    .addTag('Santé', "État de l'API et de ses dépendances")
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
