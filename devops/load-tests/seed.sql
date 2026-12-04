-- Données de test de charge (documentation/PERFORMANCES.md) : propriétaires et annonces publiées
-- fictives, reconnaissables à leur adresse « @charge.invalid ». Sur la recette ou un poste seulement.
--   psql -v ON_ERROR_STOP=1 -v vehicles=2000 -f seed.sql
-- À retirer ensuite avec cleanup.sql.
\if :{?vehicles}
\else
  \set vehicles 2000
\endif

BEGIN;

-- Un propriétaire pour cinq annonces.
INSERT INTO users (id, email, email_verified_at, first_name, last_name, updated_at)
SELECT gen_random_uuid(), format('proprietaire-%s@charge.invalid', n), now(), 'Charge',
  format('Proprietaire %s', n), now()
FROM generate_series(1, greatest(1, :vehicles / 5)) AS n;

INSERT INTO user_roles (user_id, role)
SELECT u.id, r.role::"Role"
FROM users u CROSS JOIN (VALUES ('RENTER'), ('OWNER')) AS r(role)
WHERE u.email LIKE '%@charge.invalid';

-- Annonces : 60 % à Cotonou, le reste réparti entre les autres villes actives.
WITH owners AS (
  SELECT id, row_number() OVER (ORDER BY email) - 1 AS rn, count(*) OVER () AS total
  FROM users WHERE email LIKE '%@charge.invalid'
),
cotonou AS (SELECT id FROM cities WHERE country_code = 'BJ' AND slug = 'cotonou'),
others AS (
  SELECT id, row_number() OVER (ORDER BY position, slug) - 1 AS rn, count(*) OVER () AS total
  FROM cities WHERE country_code = 'BJ' AND active AND slug <> 'cotonou'
),
numbers AS (SELECT g FROM generate_series(1, :vehicles) AS g)
INSERT INTO vehicles (
  id, owner_user_id, status, category, make, model, year, transmission, fuel, seats,
  air_conditioning, color, description, registration_number, city_id, district, daily_price,
  weekly_discount_percent, monthly_discount_percent, deposit_amount, daily_mileage_limit_km,
  driver_option, driver_daily_price, min_rental_days, max_rental_days, notice_days, published_at,
  updated_at
)
SELECT
  gen_random_uuid(),
  o.id,
  'PUBLISHED',
  (ARRAY['CITY_CAR', 'SEDAN', 'SUV', 'FOUR_BY_FOUR', 'PICKUP', 'MINIBUS', 'VAN'])[1 + g % 7]::"VehicleCategory",
  (ARRAY['Toyota', 'Hyundai', 'Kia', 'Nissan', 'Peugeot', 'Mitsubishi'])[1 + g % 6],
  (ARRAY['Corolla', 'Tucson', 'Picanto', 'Navara', '508', 'Pajero', 'Hiace'])[1 + g % 7],
  2008 + g % 17,
  (ARRAY['MANUAL', 'AUTOMATIC'])[1 + g % 2]::"Transmission",
  (ARRAY['PETROL', 'DIESEL', 'PETROL', 'HYBRID'])[1 + g % 4]::"FuelType",
  (ARRAY[5, 5, 7, 5, 5, 15, 9])[1 + g % 7],
  g % 5 <> 0,
  (ARRAY['Blanc', 'Gris', 'Noir', 'Bleu', 'Rouge'])[1 + g % 5],
  'Annonce fictive du test de charge.',
  format('CHG %s', lpad(g::text, 6, '0')),
  CASE WHEN g % 10 < 6 OR (SELECT count(*) FROM others) = 0 THEN (SELECT id FROM cotonou)
       ELSE (SELECT id FROM others WHERE rn = g % others_total.total) END,
  format('Quartier %s', g % 40),
  15000 + (g * 7919 % 60) * 1000,
  CASE WHEN g % 3 = 0 THEN 10 END,
  CASE WHEN g % 3 = 0 THEN 20 END,
  100000,
  CASE WHEN g % 2 = 0 THEN 200 END,
  (ARRAY['WITHOUT_DRIVER', 'WITH_DRIVER', 'BOTH'])[1 + g % 3]::"DriverOption",
  CASE WHEN g % 3 = 0 THEN NULL ELSE 10000 END,
  1 + g % 3,
  30,
  g % 3,
  now() - make_interval(days => g % 90, mins => g),
  now()
FROM numbers
JOIN owners o ON o.rn = g % o.total
CROSS JOIN (SELECT greatest(count(*), 1) AS total FROM others) AS others_total;

-- Trois photos par annonce (fichiers absents : les images ne font pas partie du test).
INSERT INTO vehicle_photos (id, vehicle_id, view, position, content_type, size, storage_key,
  thumbnail_storage_key, thumbnail_size)
SELECT gen_random_uuid(), v.id, p.view::"VehiclePhotoView", p.position, 'image/jpeg', 600000,
  format('charge/%s/%s.jpg', v.id, p.position), format('charge/%s/%s-mini.jpg', v.id, p.position),
  40000
FROM vehicles v
JOIN users u ON u.id = v.owner_user_id AND u.email LIKE '%@charge.invalid'
CROSS JOIN (VALUES ('FRONT', 0), ('SIDE', 1), ('INTERIOR', 2)) AS p(view, position);

-- Un tiers des annonces indisponibles quelques jours dans le mois qui vient.
INSERT INTO vehicle_unavailabilities (id, vehicle_id, starts_on, ends_on, note)
SELECT gen_random_uuid(), v.id, current_date + (n % 25)::int, current_date + (n % 25 + 1 + n % 5)::int,
  'Test de charge'
FROM (
  SELECT v.id, row_number() OVER (ORDER BY v.id) AS n
  FROM vehicles v JOIN users u ON u.id = v.owner_user_id AND u.email LIKE '%@charge.invalid'
) AS v
WHERE n % 3 = 0;

COMMIT;

ANALYZE users;
ANALYZE vehicles;
ANALYZE vehicle_photos;
ANALYZE vehicle_unavailabilities;

SELECT count(*) AS annonces_de_test FROM vehicles v
JOIN users u ON u.id = v.owner_user_id WHERE u.email LIKE '%@charge.invalid';
