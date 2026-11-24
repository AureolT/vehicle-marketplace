import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Configuration du CLI Prisma (generate, migrate…).
// DATABASE_URL est lue depuis backend/.env ou depuis l'environnement.
// Elle est facultative pour `prisma generate` (aucune connexion nécessaire, ex. en CI),
// mais les commandes `migrate` échouent explicitement si elle est absente.
const databaseUrl = process.env.DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  ...(databaseUrl ? { datasource: { url: databaseUrl } } : {}),
});
