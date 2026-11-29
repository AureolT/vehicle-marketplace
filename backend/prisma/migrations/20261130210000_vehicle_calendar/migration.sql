CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "vehicles" ADD COLUMN     "max_rental_days" SMALLINT NOT NULL DEFAULT 30,
ADD COLUMN     "min_rental_days" SMALLINT NOT NULL DEFAULT 1,
ADD COLUMN     "notice_days" SMALLINT NOT NULL DEFAULT 1;

CREATE TABLE "vehicle_unavailabilities" (
    "id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "note" VARCHAR(200),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_unavailabilities_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "vehicle_unavailabilities_vehicle_id_starts_on_idx" ON "vehicle_unavailabilities"("vehicle_id", "starts_on");

ALTER TABLE "vehicle_unavailabilities" ADD CONSTRAINT "vehicle_unavailabilities_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "vehicle_unavailabilities" ADD CONSTRAINT "vehicle_unavailabilities_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Location à la journée : une période d'indisponibilité couvre ses deux bornes ; deux périodes d'un même
-- véhicule ne peuvent pas se chevaucher (contrainte d'exclusion sur les intervalles de dates).
ALTER TABLE "vehicle_unavailabilities"
  ADD CONSTRAINT "vehicle_unavailabilities_dates_check" CHECK ("ends_on" >= "starts_on"),
  ADD CONSTRAINT "vehicle_unavailabilities_length_check" CHECK ("ends_on" - "starts_on" < 366),
  ADD CONSTRAINT "vehicle_unavailabilities_no_overlap"
    EXCLUDE USING gist ("vehicle_id" WITH =, daterange("starts_on", "ends_on", '[]') WITH &&);

ALTER TABLE "vehicles"
  ADD CONSTRAINT "vehicles_rental_days_check"
    CHECK ("min_rental_days" BETWEEN 1 AND 90 AND "max_rental_days" BETWEEN "min_rental_days" AND 90),
  ADD CONSTRAINT "vehicles_notice_days_check" CHECK ("notice_days" BETWEEN 0 AND 30);
