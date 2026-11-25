import 'dotenv/config';
import { defineConfig } from 'prisma/config';

// Facultative pour `prisma generate`, qui ne se connecte pas (cas de la CI).
const databaseUrl = process.env.DATABASE_URL;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  ...(databaseUrl ? { datasource: { url: databaseUrl } } : {}),
});
