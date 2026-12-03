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

const REFERENCE_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

// Location terminée il y a une heure (départ signé, 7 jours), écrite directement en base : le parcours
// complet est couvert par inspection.spec.ts ; ici on part de la fin de la location.
export async function completedRental(
  vehicleId: string,
  renterEmail: string,
  ownerEmail: string,
): Promise<string> {
  const reference = `DH-${Array.from(
    { length: 8 },
    () => REFERENCE_ALPHABET[Math.floor(Math.random() * REFERENCE_ALPHABET.length)],
  ).join('')}`;
  const client = new pg.Client({ connectionString: backendEnv().DATABASE_URL });
  await client.connect();
  try {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO bookings (
         id, reference, vehicle_id, renter_id, owner_user_id, status, starts_on, ends_on, days,
         with_driver, daily_price, base_amount, total_amount, deposit_amount, commission_rate_bps,
         created_at, respond_by, responded_at, pay_by, paid_at, started_at, completed_at, updated_at
       )
       SELECT gen_random_uuid(), $1, $2::uuid, renter.id, owner.id, 'COMPLETED',
         current_date - 8, current_date - 2, 7, false, 25000, 175000, 175000, 100000, 1000,
         now() - interval '20 days', now() - interval '19 days', now() - interval '19 days',
         now() - interval '18 days', now() - interval '18 days', now() - interval '8 days',
         now() - interval '1 hour', now()
       FROM users renter, users owner
       WHERE renter.email = $3 AND owner.email = $4
       RETURNING id`,
      [reference, vehicleId, renterEmail, ownerEmail],
    );
    if (rows.length !== 1) throw new Error('Comptes introuvables pour la location');
    return rows[0]!.id;
  } finally {
    await client.end();
  }
}
