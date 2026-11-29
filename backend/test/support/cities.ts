import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../../src/prisma/prisma.service.js';

// Les villes sont des données de référence (créées par migration) : la réinitialisation des tests les conserve.
export async function cityId(app: INestApplication, slug = 'cotonou', countryCode = 'BJ') {
  const city = await app
    .get(PrismaService)
    .city.findFirstOrThrow({ where: { countryCode, slug }, select: { id: true } });
  return city.id;
}
