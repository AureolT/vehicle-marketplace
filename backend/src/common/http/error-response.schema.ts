import { z } from 'zod';

export const errorResponseSchema = z
  .object({
    statusCode: z.int().min(400).max(599).meta({ example: 404 }),
    error: z.string().meta({ description: 'Libellé HTTP du statut', example: 'Not Found' }),
    message: z.union([z.string(), z.array(z.string())]).meta({
      description: 'Message lisible, ou liste des erreurs de validation',
      example: 'Ressource introuvable',
    }),
  })
  .meta({ id: 'ErrorResponse', description: "Format commun des réponses d'erreur de l'API" });

export type ErrorResponse = z.infer<typeof errorResponseSchema>;
