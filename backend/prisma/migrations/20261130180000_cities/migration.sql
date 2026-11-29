CREATE TABLE "cities" (
    "id" UUID NOT NULL,
    "country_code" CHAR(2) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "position" SMALLINT NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cities_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cities_country_code_check" CHECK ("country_code" ~ '^[A-Z]{2}$'),
    CONSTRAINT "cities_slug_check" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    CONSTRAINT "cities_name_check" CHECK (length(trim("name")) >= 2)
);

CREATE UNIQUE INDEX "cities_country_code_slug_key" ON "cities"("country_code", "slug");
CREATE UNIQUE INDEX "cities_country_code_name_key" ON "cities"("country_code", "name");

-- Villes du Bénin proposées au lancement ; d'autres s'ajoutent sans modifier le code.
INSERT INTO "cities" ("id", "country_code", "name", "slug", "position") VALUES
  (gen_random_uuid(), 'BJ', 'Cotonou', 'cotonou', 1),
  (gen_random_uuid(), 'BJ', 'Abomey-Calavi', 'abomey-calavi', 2),
  (gen_random_uuid(), 'BJ', 'Porto-Novo', 'porto-novo', 3),
  (gen_random_uuid(), 'BJ', 'Parakou', 'parakou', 4),
  (gen_random_uuid(), 'BJ', 'Ouidah', 'ouidah', 5),
  (gen_random_uuid(), 'BJ', 'Bohicon', 'bohicon', 6),
  (gen_random_uuid(), 'BJ', 'Natitingou', 'natitingou', 7),
  (gen_random_uuid(), 'BJ', 'Lokossa', 'lokossa', 8),
  (gen_random_uuid(), 'BJ', 'Djougou', 'djougou', 9),
  (gen_random_uuid(), 'BJ', 'Kandi', 'kandi', 10);

-- Reprise des annonces existantes : leur ville (texte libre) est rattachée à la liste, sans tenir compte des
-- majuscules ni des accents ; une ville inconnue est ajoutée à la liste plutôt que perdue.
ALTER TABLE "vehicles" ADD COLUMN "city_id" UUID;

CREATE FUNCTION pg_temp.city_slug(value TEXT) RETURNS TEXT AS $$
  SELECT trim(BOTH '-' FROM regexp_replace(
    lower(translate(trim(value), 'ÀÂÄÁÃÇÈÉÊËÌÍÎÏÑÒÓÔÖÕÙÚÛÜÝàâäáãçèéêëìíîïñòóôöõùúûüýÿ',
                                 'AAAAACEEEEIIIINOOOOOUUUUYaaaaaceeeeiiiinooooouuuuyy')),
    '[^a-z0-9]+', '-', 'g'))
$$ LANGUAGE SQL IMMUTABLE;

INSERT INTO "cities" ("id", "country_code", "name", "slug", "position")
SELECT gen_random_uuid(), v."country_code", min(trim(v."city")), pg_temp.city_slug(v."city"), 100
FROM "vehicles" v
WHERE NOT EXISTS (
  SELECT 1 FROM "cities" c
  WHERE c."country_code" = v."country_code" AND c."slug" = pg_temp.city_slug(v."city")
)
GROUP BY v."country_code", pg_temp.city_slug(v."city");

UPDATE "vehicles" v SET "city_id" = c."id"
FROM "cities" c
WHERE c."country_code" = v."country_code" AND c."slug" = pg_temp.city_slug(v."city");

ALTER TABLE "vehicles" ALTER COLUMN "city_id" SET NOT NULL;

DROP INDEX "vehicles_status_city_idx";
ALTER TABLE "vehicles" DROP COLUMN "city";
CREATE INDEX "vehicles_status_city_id_idx" ON "vehicles"("status", "city_id");

ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
