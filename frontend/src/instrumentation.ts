import type { Instrumentation } from 'next';

// Démarrage du serveur du site : suivi des erreurs (src/lib/error-tracking.ts) quand SENTRY_DSN est fourni.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || !process.env.SENTRY_DSN) return;
  const { initErrorTracking } = await import('./lib/error-tracking');
  initErrorTracking();
}

// Erreur d'une page, d'une route ou d'une action côté serveur. Seul le modèle de la route est transmis :
// pas l'adresse demandée (identifiants, paramètres) ni les en-têtes.
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || !process.env.SENTRY_DSN) return;
  const { reportRouteError } = await import('./lib/error-tracking');
  reportRouteError(error, {
    method: request.method,
    routePath: context.routePath,
    routeType: context.routeType,
  });
};
