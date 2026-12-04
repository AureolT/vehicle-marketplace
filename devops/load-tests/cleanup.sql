-- Retire les données du test de charge (seed.sql) : comptes « @charge.invalid », et par cascade leurs
-- annonces, photos et indisponibilités.
--   psql -v ON_ERROR_STOP=1 -f cleanup.sql
DELETE FROM users WHERE email LIKE '%@charge.invalid';
ANALYZE vehicles;
