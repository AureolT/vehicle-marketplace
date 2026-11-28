import {
  type INestApplication,
  StandardSchemaValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { Env } from './config/env.schema.js';
import { setupSwagger } from './openapi/openapi.js';

export function configureApp(app: INestApplication): INestApplication {
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  // L'API ne sert que du JSON (et Swagger en développement) : la politique de contenu (CSP) est
  // portée par le site ; les autres en-têtes (nosniff, frame, référent, HSTS…) s'appliquent ici.
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cookieParser());
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();

  const config = app.get<ConfigService<Env, true>>(ConfigService);
  const trustedProxies = config.get('TRUST_PROXY', { infer: true });
  if (trustedProxies > 0) {
    // Nombre exact de relais qui ajoutent une entrée fiable à X-Forwarded-For : au-delà, l'IP serait falsifiable.
    (app.getHttpAdapter().getInstance() as { set(key: string, value: unknown): void }).set(
      'trust proxy',
      trustedProxies,
    );
  }
  if (config.get('SWAGGER_ENABLED', { infer: true })) {
    setupSwagger(app);
  }
  return app;
}
