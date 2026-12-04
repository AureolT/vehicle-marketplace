import { ConsoleLogger, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { Env } from './config/env.schema.js';
import { configureApp } from './configure-app.js';
import { initErrorTracking } from './observability/error-tracking.js';
import { requestLog } from './observability/request-log.js';

// Journaux JSON en production (une ligne par événement, lisible par `docker compose logs` et un outil
// de recherche), texte lisible en développement.
const json =
  (process.env.LOG_FORMAT ?? (process.env.NODE_ENV === 'production' ? 'json' : 'text')) === 'json';

async function bootstrap(): Promise<void> {
  const tracking = initErrorTracking({
    dsn: process.env.SENTRY_DSN || undefined,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || 'development',
    release: process.env.APP_VERSION || undefined,
  });
  const app = configureApp(
    // Corps brut conservé : la signature du webhook de l'agrégateur se vérifie dessus.
    await NestFactory.create(AppModule, {
      rawBody: true,
      logger: new ConsoleLogger({ json, colors: !json, prefix: 'dohoun-api' }),
    }),
  );
  app.use(requestLog);
  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const port = config.get('PORT', { infer: true });

  await app.listen(port);
  Logger.log(`API démarrée sur le port ${port}`, 'Bootstrap');
  if (tracking) Logger.log('Suivi des erreurs actif', 'Bootstrap');
}

await bootstrap();
