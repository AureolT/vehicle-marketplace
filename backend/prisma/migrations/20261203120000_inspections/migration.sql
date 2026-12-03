-- CreateEnum
CREATE TYPE "InspectionKind" AS ENUM ('DEPARTURE', 'RETURN');

-- CreateEnum
CREATE TYPE "InspectionStatus" AS ENUM ('DRAFT', 'SUBMITTED', 'SIGNED', 'CONTESTED');

-- CreateEnum
CREATE TYPE "FuelLevel" AS ENUM ('EMPTY', 'QUARTER', 'HALF', 'THREE_QUARTERS', 'FULL');

-- CreateEnum
CREATE TYPE "Cleanliness" AS ENUM ('CLEAN', 'NEEDS_CLEANING', 'DIRTY');

-- CreateEnum
CREATE TYPE "InspectionEquipment" AS ENUM ('SPARE_WHEEL', 'JACK', 'WARNING_TRIANGLE', 'SAFETY_VEST', 'VEHICLE_PAPERS');

-- CreateEnum
CREATE TYPE "InspectionAnswerMethod" AS ENUM ('APP', 'SMS_CODE', 'TACIT');

-- CreateEnum
CREATE TYPE "RetentionReason" AS ENUM ('DAMAGE', 'FUEL', 'MILEAGE', 'CLEANING', 'LATE_RETURN', 'OTHER');

-- CreateEnum
CREATE TYPE "InspectionFileKind" AS ENUM ('FRONT', 'BACK', 'LEFT', 'RIGHT', 'DASHBOARD', 'INTERIOR_FRONT', 'INTERIOR_BACK', 'TRUNK', 'EXTRA', 'DAMAGE', 'RETENTION_PROOF');

-- CreateEnum
CREATE TYPE "InspectionRemarkKind" AS ENUM ('DIFFERENCE', 'REOPENED');

-- AlterEnum
ALTER TYPE "BookingCancelReason" ADD VALUE 'VEHICLE_NOT_PROVIDED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'INSPECTION_TO_SIGN';
ALTER TYPE "NotificationType" ADD VALUE 'INSPECTION_DIFFERENCE';
ALTER TYPE "NotificationType" ADD VALUE 'RENTAL_STARTED';
ALTER TYPE "NotificationType" ADD VALUE 'VEHICLE_NOT_PROVIDED';
ALTER TYPE "NotificationType" ADD VALUE 'RETURN_TO_REVIEW';
ALTER TYPE "NotificationType" ADD VALUE 'RETURN_RESPONSE_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'RETURN_INSPECTION_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'RETENTION_CONTESTED';
ALTER TYPE "NotificationType" ADD VALUE 'RENTAL_COMPLETED';

-- AlterEnum
ALTER TYPE "OtpPurpose" ADD VALUE 'INSPECTION_SIGNATURE';

-- AlterEnum
ALTER TYPE "TransferReason" ADD VALUE 'DEPOSIT_RETENTION';

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "completed_at" TIMESTAMPTZ(3),
ADD COLUMN     "daily_mileage_limit_km" INTEGER,
ADD COLUMN     "started_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "contracts" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "template_version" SMALLINT NOT NULL,
    "content" JSONB NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "owner_accepted_at" TIMESTAMPTZ(3) NOT NULL,
    "owner_accepted_by_id" UUID,
    "renter_accepted_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspections" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "kind" "InspectionKind" NOT NULL,
    "status" "InspectionStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 0,
    "odometer_km" INTEGER,
    "fuel_level" "FuelLevel",
    "cleanliness" "Cleanliness",
    "equipment" "InspectionEquipment"[] DEFAULT ARRAY[]::"InspectionEquipment"[],
    "notes" VARCHAR(500),
    "deposit_amount" INTEGER NOT NULL,
    "retention_amount" INTEGER NOT NULL DEFAULT 0,
    "retention_reason" "RetentionReason",
    "retention_comment" VARCHAR(500),
    "submitted_at" TIMESTAMPTZ(3),
    "submitted_by_id" UUID,
    "respond_by" TIMESTAMPTZ(3),
    "answered_at" TIMESTAMPTZ(3),
    "answer_method" "InspectionAnswerMethod",
    "renter_comment" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "inspections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspection_damages" (
    "id" UUID NOT NULL,
    "inspection_id" UUID NOT NULL,
    "area" VARCHAR(80) NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inspection_damages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspection_files" (
    "id" UUID NOT NULL,
    "inspection_id" UUID NOT NULL,
    "kind" "InspectionFileKind" NOT NULL,
    "damage_id" UUID,
    "content_type" VARCHAR(100) NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "storage_key" VARCHAR(255) NOT NULL,
    "uploaded_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inspection_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inspection_remarks" (
    "id" UUID NOT NULL,
    "inspection_id" UUID NOT NULL,
    "kind" "InspectionRemarkKind" NOT NULL,
    "version" INTEGER NOT NULL,
    "author_id" UUID,
    "text" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inspection_remarks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "contracts_booking_id_key" ON "contracts"("booking_id");

-- CreateIndex
CREATE INDEX "inspections_status_respond_by_idx" ON "inspections"("status", "respond_by");

-- CreateIndex
CREATE UNIQUE INDEX "inspections_booking_id_kind_key" ON "inspections"("booking_id", "kind");

-- CreateIndex
CREATE INDEX "inspection_damages_inspection_id_idx" ON "inspection_damages"("inspection_id");

-- CreateIndex
CREATE UNIQUE INDEX "inspection_files_storage_key_key" ON "inspection_files"("storage_key");

-- CreateIndex
CREATE INDEX "inspection_files_inspection_id_kind_idx" ON "inspection_files"("inspection_id", "kind");

-- CreateIndex
CREATE INDEX "inspection_files_damage_id_idx" ON "inspection_files"("damage_id");

-- CreateIndex
CREATE INDEX "inspection_remarks_inspection_id_created_at_idx" ON "inspection_remarks"("inspection_id", "created_at");

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_owner_accepted_by_id_fkey" FOREIGN KEY ("owner_accepted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_damages" ADD CONSTRAINT "inspection_damages_inspection_id_fkey" FOREIGN KEY ("inspection_id") REFERENCES "inspections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_files" ADD CONSTRAINT "inspection_files_inspection_id_fkey" FOREIGN KEY ("inspection_id") REFERENCES "inspections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_files" ADD CONSTRAINT "inspection_files_damage_id_fkey" FOREIGN KEY ("damage_id") REFERENCES "inspection_damages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_files" ADD CONSTRAINT "inspection_files_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_remarks" ADD CONSTRAINT "inspection_remarks_inspection_id_fkey" FOREIGN KEY ("inspection_id") REFERENCES "inspections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inspection_remarks" ADD CONSTRAINT "inspection_remarks_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Règles d'ETATS_DES_LIEUX.md garanties par la base. Les valeurs ajoutées aux types ci-dessus ne peuvent pas
-- servir dans la même transaction : les comparaisons passent par le texte (::text).

-- Kilométrage figé à la demande, comme le prix ; repris de l'annonce pour les réservations existantes.
UPDATE "bookings" AS b SET "daily_mileage_limit_km" = v."daily_mileage_limit_km"
  FROM "vehicles" AS v WHERE v."id" = b."vehicle_id";
UPDATE "bookings" SET "started_at" = COALESCE("paid_at", "updated_at")
  WHERE "status" IN ('IN_PROGRESS', 'COMPLETED');
UPDATE "bookings" SET "completed_at" = "updated_at" WHERE "status" = 'COMPLETED';

ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_mileage_check" CHECK ("daily_mileage_limit_km" IS NULL OR "daily_mileage_limit_km" > 0),
  ADD CONSTRAINT "bookings_started_check" CHECK (
    ("status" IN ('IN_PROGRESS', 'COMPLETED')) = ("started_at" IS NOT NULL)
  ),
  ADD CONSTRAINT "bookings_completed_check" CHECK (
    ("status" = 'COMPLETED') = ("completed_at" IS NOT NULL)
    AND ("completed_at" IS NULL OR "completed_at" >= "started_at")
  );

-- La retenue sur la caution est versée au bénéficiaire sans commission.
ALTER TABLE "transfers" DROP CONSTRAINT "transfers_kind_check";
ALTER TABLE "transfers"
  ADD CONSTRAINT "transfers_kind_check" CHECK (
    ("kind" = 'REFUND' AND "reason"::text IN ('CANCELLATION', 'OVERPAYMENT', 'DEPOSIT_RETURN')
      AND "renter_id" IS NOT NULL AND "owner_user_id" IS NULL AND "agency_id" IS NULL
      AND "fees_paid_by" = 'PLATFORM' AND "commission_amount" = 0 AND "withheld_amount" = 0)
    OR ("kind" = 'PAYOUT' AND "reason"::text IN ('DEPARTURE', 'LATE_CANCELLATION', 'DEPOSIT_RETENTION')
      AND "renter_id" IS NULL AND num_nonnulls("owner_user_id", "agency_id") = 1
      AND "fees_paid_by" IN ('PLATFORM', 'BENEFICIARY')
      AND ("reason"::text <> 'DEPOSIT_RETENTION' OR "commission_amount" = 0))
  );

ALTER TABLE "contracts"
  ADD CONSTRAINT "contracts_sha256_check" CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  ADD CONSTRAINT "contracts_content_check" CHECK ("template_version" >= 1 AND jsonb_typeof("content") = 'object');

ALTER TABLE "inspections"
  ADD CONSTRAINT "inspections_amounts_check" CHECK (
    "deposit_amount" >= 0
    AND "retention_amount" BETWEEN 0 AND "deposit_amount"
    AND ("retention_amount" > 0) = ("retention_reason" IS NOT NULL)
    AND ("retention_amount" = 0 OR "retention_comment" IS NOT NULL)
  ),
  ADD CONSTRAINT "inspections_departure_check" CHECK (
    "kind" = 'RETURN'
    OR ("retention_amount" = 0 AND "status" <> 'CONTESTED' AND "respond_by" IS NULL
      AND "answer_method" IS DISTINCT FROM 'TACIT')
  ),
  ADD CONSTRAINT "inspections_odometer_check" CHECK ("odometer_km" IS NULL OR "odometer_km" BETWEEN 0 AND 2000000),
  ADD CONSTRAINT "inspections_submitted_check" CHECK (
    "status" = 'DRAFT'
    OR ("submitted_at" IS NOT NULL AND "version" >= 1 AND "odometer_km" IS NOT NULL
      AND "fuel_level" IS NOT NULL AND "cleanliness" IS NOT NULL)
  ),
  ADD CONSTRAINT "inspections_respond_by_check" CHECK (
    "kind" = 'DEPARTURE' OR "status" <> 'SUBMITTED' OR "respond_by" IS NOT NULL
  ),
  ADD CONSTRAINT "inspections_answered_check" CHECK (
    ("status" IN ('SIGNED', 'CONTESTED')) = ("answered_at" IS NOT NULL AND "answer_method" IS NOT NULL)
  ),
  ADD CONSTRAINT "inspections_contested_check" CHECK (
    "status" <> 'CONTESTED'
    OR ("answer_method" = 'APP' AND "renter_comment" IS NOT NULL AND "retention_amount" > 0)
  );

ALTER TABLE "inspection_damages"
  ADD CONSTRAINT "inspection_damages_text_check" CHECK (btrim("area") <> '' AND btrim("description") <> '');

ALTER TABLE "inspection_files"
  ADD CONSTRAINT "inspection_files_damage_check" CHECK (("kind" = 'DAMAGE') = ("damage_id" IS NOT NULL)),
  ADD CONSTRAINT "inspection_files_type_check" CHECK (
    "content_type" IN ('image/jpeg', 'image/png', 'image/webp')
    OR ("content_type" = 'application/pdf' AND "kind" = 'RETENTION_PROOF')
  ),
  ADD CONSTRAINT "inspection_files_size_check" CHECK ("size" > 0 AND "sha256" ~ '^[0-9a-f]{64}$');

-- Une seule photo par vue obligatoire, et un seul justificatif de retenue, par état des lieux.
CREATE UNIQUE INDEX "inspection_files_one_per_view" ON "inspection_files" ("inspection_id", "kind")
  WHERE "kind" NOT IN ('EXTRA', 'DAMAGE');

ALTER TABLE "inspection_remarks"
  ADD CONSTRAINT "inspection_remarks_check" CHECK (
    "version" >= 1 AND ("kind" <> 'DIFFERENCE' OR "text" IS NOT NULL)
  );
