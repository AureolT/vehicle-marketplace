import { applyDecorators } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { errorResponseSchema } from './error-response.schema.js';

const descriptions: Record<number, string> = {
  400: 'Requête invalide',
  401: 'Authentification requise',
  403: 'Accès refusé',
  404: 'Ressource introuvable',
  409: 'Conflit avec l’état actuel de la ressource',
  413: 'Fichier trop volumineux',
  422: 'Données invalides',
  429: 'Trop de requêtes',
  500: 'Erreur interne du serveur',
};

export function ApiErrorResponses(...statuses: (keyof typeof descriptions)[]) {
  return applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({
        status,
        description: descriptions[status],
        standardSchema: errorResponseSchema,
      }),
    ),
  );
}
