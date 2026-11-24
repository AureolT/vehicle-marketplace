import { type INestApplication, VersioningType } from '@nestjs/common';

/**
 * Réglages HTTP communs à main.ts et aux tests e2e,
 * pour que les tests vérifient exactement les routes exposées en production.
 * Toutes les routes sont servies sous /api/v1/… par défaut.
 */
export function configureApp(app: INestApplication): INestApplication {
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableShutdownHooks();
  return app;
}
