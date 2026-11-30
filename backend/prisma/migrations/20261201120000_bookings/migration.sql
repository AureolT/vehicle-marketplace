-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('PENDING', 'DECLINED', 'EXPIRED', 'ACCEPTED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BookingParty" AS ENUM ('RENTER', 'OWNER');

-- CreateEnum
CREATE TYPE "BookingDeclineReason" AS ENUM ('VEHICLE_UNAVAILABLE', 'RENTER_PROFILE', 'OTHER');

-- CreateEnum
CREATE TYPE "BookingCancelReason" AS ENUM ('PLANS_CHANGED', 'FOUND_OTHER_VEHICLE', 'OWNER_PROBLEM', 'VEHICLE_UNAVAILABLE', 'BREAKDOWN_OR_ACCIDENT', 'OTHER');

-- AlterTable
ALTER TABLE "vehicle_unavailabilities" ADD COLUMN     "booking_id" UUID;

-- CreateTable
CREATE TABLE "bookings" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(12) NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "renter_id" UUID NOT NULL,
    "owner_user_id" UUID,
    "agency_id" UUID,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING',
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "days" SMALLINT NOT NULL,
    "with_driver" BOOLEAN NOT NULL,
    "message" VARCHAR(500),
    "currency" CHAR(3) NOT NULL DEFAULT 'XOF',
    "daily_price" INTEGER NOT NULL,
    "base_amount" INTEGER NOT NULL,
    "discount_percent" SMALLINT NOT NULL DEFAULT 0,
    "discount_amount" INTEGER NOT NULL DEFAULT 0,
    "driver_daily_price" INTEGER,
    "driver_amount" INTEGER NOT NULL DEFAULT 0,
    "total_amount" INTEGER NOT NULL,
    "deposit_amount" INTEGER NOT NULL,
    "commission_rate_bps" SMALLINT NOT NULL,
    "respond_by" TIMESTAMPTZ(3) NOT NULL,
    "responded_at" TIMESTAMPTZ(3),
    "responded_by_id" UUID,
    "pay_by" TIMESTAMPTZ(3),
    "decline_reason" "BookingDeclineReason",
    "decline_comment" VARCHAR(300),
    "expired_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by" "BookingParty",
    "cancelled_by_id" UUID,
    "cancel_reason" "BookingCancelReason",
    "cancel_comment" VARCHAR(300),
    "renter_refund_amount" INTEGER,
    "retained_amount" INTEGER,
    "retained_commission_amount" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_events" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "actor_id" UUID,
    "from_status" "BookingStatus",
    "to_status" "BookingStatus" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bookings_reference_key" ON "bookings"("reference");

-- CreateIndex
CREATE INDEX "bookings_renter_id_created_at_idx" ON "bookings"("renter_id", "created_at");

-- CreateIndex
CREATE INDEX "bookings_vehicle_id_starts_on_idx" ON "bookings"("vehicle_id", "starts_on");

-- CreateIndex
CREATE INDEX "bookings_owner_user_id_status_idx" ON "bookings"("owner_user_id", "status");

-- CreateIndex
CREATE INDEX "bookings_agency_id_status_idx" ON "bookings"("agency_id", "status");

-- CreateIndex
CREATE INDEX "bookings_status_respond_by_idx" ON "bookings"("status", "respond_by");

-- CreateIndex
CREATE INDEX "bookings_status_pay_by_idx" ON "bookings"("status", "pay_by");

-- CreateIndex
CREATE INDEX "booking_events_booking_id_created_at_idx" ON "booking_events"("booking_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "vehicle_unavailabilities_booking_id_key" ON "vehicle_unavailabilities"("booking_id");

-- AddForeignKey
ALTER TABLE "vehicle_unavailabilities" ADD CONSTRAINT "vehicle_unavailabilities_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_renter_id_fkey" FOREIGN KEY ("renter_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_agency_id_fkey" FOREIGN KEY ("agency_id") REFERENCES "agencies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_responded_by_id_fkey" FOREIGN KEY ("responded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_events" ADD CONSTRAINT "booking_events_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_events" ADD CONSTRAINT "booking_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Le prix est figé à la demande : chaque ligne doit se recalculer exactement (francs CFA entiers).
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_reference_check" CHECK ("reference" ~ '^DH-[0-9A-HJKMNP-TV-Z]{8}$'),
  ADD CONSTRAINT "bookings_beneficiary_check" CHECK (num_nonnulls("owner_user_id", "agency_id") = 1),
  ADD CONSTRAINT "bookings_days_check"
    CHECK ("days" BETWEEN 1 AND 90 AND "days" = "ends_on" - "starts_on" + 1),
  ADD CONSTRAINT "bookings_currency_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "bookings_price_check" CHECK (
    "daily_price" > 0
    AND "base_amount" = "days" * "daily_price"
    AND "discount_percent" BETWEEN 0 AND 90
    AND "discount_amount" BETWEEN 0 AND "base_amount"
    AND "total_amount" = "base_amount" - "discount_amount" + "driver_amount"
    AND "deposit_amount" >= 0
    AND "commission_rate_bps" BETWEEN 0 AND 10000
  ),
  ADD CONSTRAINT "bookings_driver_check" CHECK (
    ("with_driver" AND "driver_daily_price" IS NOT NULL AND "driver_daily_price" > 0
      AND "driver_amount" = "days" * "driver_daily_price")
    OR (NOT "with_driver" AND "driver_daily_price" IS NULL AND "driver_amount" = 0)
  ),
  ADD CONSTRAINT "bookings_respond_by_check" CHECK ("respond_by" > "created_at"),
  ADD CONSTRAINT "bookings_accepted_check" CHECK (
    "status" NOT IN ('ACCEPTED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED')
    OR ("responded_at" IS NOT NULL AND "pay_by" IS NOT NULL)
  ),
  ADD CONSTRAINT "bookings_declined_check" CHECK (
    ("status" = 'DECLINED') = ("decline_reason" IS NOT NULL)
    AND ("status" <> 'DECLINED' OR "responded_at" IS NOT NULL)
  ),
  ADD CONSTRAINT "bookings_expired_check" CHECK (("status" = 'EXPIRED') = ("expired_at" IS NOT NULL)),
  ADD CONSTRAINT "bookings_cancelled_check" CHECK (
    ("status" = 'CANCELLED') = ("cancelled_at" IS NOT NULL)
    AND ("status" <> 'CANCELLED' OR (
      "cancelled_by" IS NOT NULL
      AND "renter_refund_amount" IS NOT NULL
      AND "retained_amount" IS NOT NULL
      AND "retained_commission_amount" IS NOT NULL
      AND "renter_refund_amount" BETWEEN 0 AND "total_amount" + "deposit_amount"
      AND "retained_amount" BETWEEN 0 AND "total_amount"
      AND "retained_commission_amount" BETWEEN 0 AND "retained_amount"
    ))
  ),
  ADD CONSTRAINT "bookings_owner_cancel_reason_check" CHECK (
    "cancelled_by" IS DISTINCT FROM 'OWNER' OR "cancel_reason" IS NOT NULL
  );

-- Une demande en attente ne bloque rien ; une réservation acceptée, payée ou en cours bloque ses dates.
-- Les dates bloquées sont aussi inscrites dans vehicle_unavailabilities (booking_id), dont la contrainte
-- d'exclusion les protège contre les indisponibilités saisies par le propriétaire.
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_no_overlap"
    EXCLUDE USING gist ("vehicle_id" WITH =, daterange("starts_on", "ends_on", '[]') WITH &&)
    WHERE ("status" IN ('ACCEPTED', 'CONFIRMED', 'IN_PROGRESS')),
  ADD CONSTRAINT "bookings_one_request_per_renter"
    EXCLUDE USING gist (
      "vehicle_id" WITH =, "renter_id" WITH =, daterange("starts_on", "ends_on", '[]') WITH &&
    )
    WHERE ("status" IN ('PENDING', 'ACCEPTED'));
