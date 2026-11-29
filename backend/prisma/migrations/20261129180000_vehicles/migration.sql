CREATE TYPE "VehicleCategory" AS ENUM ('CITY_CAR', 'SEDAN', 'SUV', 'FOUR_BY_FOUR', 'PICKUP', 'MINIBUS', 'VAN');

CREATE TYPE "Transmission" AS ENUM ('MANUAL', 'AUTOMATIC');

CREATE TYPE "FuelType" AS ENUM ('PETROL', 'DIESEL', 'HYBRID', 'ELECTRIC');

CREATE TYPE "DriverOption" AS ENUM ('WITHOUT_DRIVER', 'WITH_DRIVER', 'BOTH');

CREATE TYPE "VehicleStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'PUBLISHED', 'SUSPENDED', 'ARCHIVED');

CREATE TABLE "vehicles" (
    "id" UUID NOT NULL,
    "owner_user_id" UUID,
    "agency_id" UUID,
    "created_by_id" UUID,
    "status" "VehicleStatus" NOT NULL DEFAULT 'DRAFT',
    "category" "VehicleCategory" NOT NULL,
    "make" VARCHAR(40) NOT NULL,
    "model" VARCHAR(60) NOT NULL,
    "year" SMALLINT NOT NULL,
    "transmission" "Transmission" NOT NULL,
    "fuel" "FuelType" NOT NULL,
    "seats" SMALLINT NOT NULL,
    "air_conditioning" BOOLEAN NOT NULL,
    "color" VARCHAR(30) NOT NULL,
    "description" VARCHAR(2000),
    "registration_number" VARCHAR(20) NOT NULL,
    "country_code" CHAR(2) NOT NULL DEFAULT 'BJ',
    "city" VARCHAR(80) NOT NULL,
    "district" VARCHAR(80) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'XOF',
    "daily_price" INTEGER NOT NULL,
    "weekly_discount_percent" SMALLINT,
    "monthly_discount_percent" SMALLINT,
    "deposit_amount" INTEGER NOT NULL,
    "daily_mileage_limit_km" INTEGER,
    "driver_option" "DriverOption" NOT NULL,
    "driver_daily_price" INTEGER,
    "published_at" TIMESTAMPTZ(3),
    "suspended_at" TIMESTAMPTZ(3),
    "suspension_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "vehicles_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "vehicles_owner_user_id_idx" ON "vehicles"("owner_user_id");

CREATE INDEX "vehicles_agency_id_idx" ON "vehicles"("agency_id");

CREATE INDEX "vehicles_status_city_idx" ON "vehicles"("status", "city");

ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_agency_id_fkey" FOREIGN KEY ("agency_id") REFERENCES "agencies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "vehicles" ADD CONSTRAINT "vehicles_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Règles des annonces, garanties aussi par la base. Montants en francs CFA entiers.
ALTER TABLE "vehicles"
  ADD CONSTRAINT "vehicles_one_owner_check"
    CHECK (("owner_user_id" IS NULL) <> ("agency_id" IS NULL)),
  ADD CONSTRAINT "vehicles_year_check" CHECK ("year" BETWEEN 1980 AND 2100),
  ADD CONSTRAINT "vehicles_seats_check" CHECK ("seats" BETWEEN 1 AND 60),
  ADD CONSTRAINT "vehicles_registration_check"
    CHECK ("registration_number" ~ '^[A-Z0-9][A-Z0-9 -]{2,18}[A-Z0-9]$'),
  ADD CONSTRAINT "vehicles_daily_price_check" CHECK ("daily_price" BETWEEN 1000 AND 5000000),
  ADD CONSTRAINT "vehicles_discounts_check"
    CHECK (coalesce("weekly_discount_percent", 0) BETWEEN 0 AND 90
       AND coalesce("monthly_discount_percent", 0) BETWEEN 0 AND 90),
  ADD CONSTRAINT "vehicles_deposit_check" CHECK ("deposit_amount" BETWEEN 0 AND 50000000),
  ADD CONSTRAINT "vehicles_mileage_check"
    CHECK ("daily_mileage_limit_km" IS NULL OR "daily_mileage_limit_km" BETWEEN 50 AND 2000),
  ADD CONSTRAINT "vehicles_driver_price_check"
    CHECK ((("driver_option" = 'WITHOUT_DRIVER') = ("driver_daily_price" IS NULL))
       AND ("driver_daily_price" IS NULL OR "driver_daily_price" BETWEEN 1000 AND 1000000)),
  ADD CONSTRAINT "vehicles_published_check"
    CHECK ("status" NOT IN ('PUBLISHED', 'SUSPENDED') OR "published_at" IS NOT NULL),
  ADD CONSTRAINT "vehicles_suspension_check"
    CHECK (("status" = 'SUSPENDED') = ("suspended_at" IS NOT NULL));

-- Une même plaque ne peut être proposée deux fois tant que l'annonce n'est pas archivée.
CREATE UNIQUE INDEX "vehicles_registration_active_key"
  ON "vehicles"("country_code", "registration_number") WHERE "status" <> 'ARCHIVED';
