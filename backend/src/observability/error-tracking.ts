import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import * as Sentry from '@sentry/node';
import type { ErrorEvent } from '@sentry/node';

// Suivi des erreurs (Sentry, région UE) : actif seulement si SENTRY_DSN est fourni. Aucune donnée
// personnelle n'est envoyée : ni requête (adresse, en-têtes, cookies, corps), ni compte, ni adresse IP ;
// seulement l'erreur, sa pile et quelques étiquettes techniques (travail, route).
let enabled = false;

export interface ErrorTrackingOptions {
  dsn?: string;
  environment: string;
  release?: string;
}

export function initErrorTracking({ dsn, environment, release }: ErrorTrackingOptions): boolean {
  if (!dsn) return false;
  Sentry.init({
    dsn,
    environment,
    release,
    // Sentry 11 collecte par défaut le compte, les cookies, les en-têtes et les corps : tout est coupé.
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
    // Intégrations choisies une à une : pas d'instrumentation HTTP, de traces ni de fil d'Ariane, qui
    // emporteraient des adresses et des paramètres de requête.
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

export function reportError(error: unknown, tags: Record<string, string> = {}): void {
  if (enabled) Sentry.captureException(error, { tags });
}

// Avant l'arrêt du processus : envoyer les erreurs encore en attente.
export async function flushErrors(timeoutMs = 2000): Promise<void> {
  if (enabled) await Sentry.flush(timeoutMs);
}

// Arrêt de l'API (SIGTERM, enableShutdownHooks) : Nest attend ce crochet avant de quitter.
@Injectable()
export class ErrorTrackingShutdown implements OnApplicationShutdown {
  async onApplicationShutdown(): Promise<void> {
    await flushErrors();
  }
}
