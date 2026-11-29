import { z } from 'zod';

export const cityQuerySchema = z.object({
  country: z
    .string()
    .regex(/^[A-Z]{2}$/, 'code pays sur deux lettres majuscules attendu')
    .default('BJ')
    .meta({ description: 'Pays (ISO 3166-1 alpha-2), Bénin par défaut', example: 'BJ' }),
});

export const citySchema = z
  .object({
    id: z.uuid(),
    name: z.string().meta({ example: 'Cotonou' }),
    slug: z
      .string()
      .meta({ description: 'Identifiant lisible, pour les adresses du site', example: 'cotonou' }),
  })
  .meta({ id: 'City' });

export const cityListSchema = z.array(citySchema).meta({ id: 'CityList' });

export type CityQuery = z.output<typeof cityQuerySchema>;
