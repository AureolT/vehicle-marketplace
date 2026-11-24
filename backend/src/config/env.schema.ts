import { z } from 'zod';

/**
 * Schéma des variables d'environnement du backend.
 * Validé au démarrage : si une variable manque ou est invalide, l'API refuse de démarrer
 * avec un message explicite, plutôt que d'échouer plus tard au premier appel.
 */
export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/, error: 'doit être une URL postgresql://…' }),
});

export type Env = z.infer<typeof envSchema>;

/** Fonction de validation branchée sur ConfigModule.forRoot({ validate }). */
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Configuration invalide :\n${details}`);
  }
  return result.data;
}
