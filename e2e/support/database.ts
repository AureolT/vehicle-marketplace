import pg from 'pg';
import { backendEnv } from './env.ts';

// Aucun écran ne permet de devenir administrateur (rôle donné par `admin:create`) : on l'attribue
// directement dans la base de test.
export async function grantAdmin(email: string): Promise<void> {
  const client = new pg.Client({ connectionString: backendEnv().DATABASE_URL });
  await client.connect();
  try {
    const { rowCount } = await client.query(
      `INSERT INTO user_roles (user_id, role) SELECT id, 'ADMIN' FROM users WHERE email = $1`,
      [email],
    );
    if (rowCount !== 1) throw new Error(`Compte introuvable : ${email}`);
  } finally {
    await client.end();
  }
}
