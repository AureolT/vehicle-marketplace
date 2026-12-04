import * as Sentry from '@sentry/node';
import type { ErrorEvent } from '@sentry/node';

// Suivi des erreurs du serveur du site (Sentry, région UE), chargé par src/instrumentation.ts et actif
// seulement si SENTRY_DSN est fourni. Rien n'est installé dans le navigateur. Aucune donnée personnelle
// n'est envoyée : ni adresse demandée, ni en-têtes, cookies ou compte ; seulement l'erreur, sa pile et le
// modèle de la route (`/vehicules/[id]`, sans l'identifiant).
let enabled = false;

export function initErrorTracking(env: NodeJS.ProcessEnv = process.env): boolean {
  const dsn = env.SENTRY_DSN;
  if (!dsn) return false;
  Sentry.init({
    dsn,
    environment: env.SENTRY_ENVIRONMENT ?? env.NODE_ENV ?? 'development',
    release: env.APP_VERSION || undefined,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      graphQL: { document: false, variables: false },
      genAI: { inputs: false, outputs: false },
      mcp: { inputs: false, outputs: false },
    },
    defaultIntegrations: false,
    integrations: [
      Sentry.dedupeIntegration(),
      Sentry.linkedErrorsIntegration(),
      Sentry.onUncaughtExceptionIntegration(),
      Sentry.onUnhandledRejectionIntegration(),
    ],
    tracesSampleRate: 0,
    beforeBreadcrumb: () => null,
    beforeSend: scrubEvent,
  });
  enabled = true;
  return true;
}

export function scrubEvent(event: ErrorEvent): ErrorEvent {
  delete event.request;
  delete event.user;
  delete event.server_name;
  delete event.breadcrumbs;
  if (event.contexts) {
    delete event.contexts.culture;
    delete event.contexts.cloud_resource;
  }
  return event;
}

export interface RouteErrorContext {
  method: string;
  routePath: string;
  routeType: string;
}

export function reportRouteError(
  error: unknown,
  { method, routePath, routeType }: RouteErrorContext,
) {
  if (!enabled) return;
  Sentry.captureException(error, {
    tags: { source: 'site', method, route: routePath, routeType },
  });
}
