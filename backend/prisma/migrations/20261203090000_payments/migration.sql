-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('MOBILE_MONEY', 'CARD');

-- CreateEnum
CREATE TYPE "MobileNetwork" AS ENUM ('MTN', 'MOOV', 'CELTIIS');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "FeePayer" AS ENUM ('PLATFORM', 'RENTER', 'BENEFICIARY');

-- CreateEnum
CREATE TYPE "TransferKind" AS ENUM ('REFUND', 'PAYOUT');

-- CreateEnum
CREATE TYPE "TransferReason" AS ENUM ('CANCELLATION', 'OVERPAYMENT', 'DEPOSIT_RETURN', 'DEPARTURE', 'LATE_CANCELLATION');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('WAITING', 'READY', 'SENT', 'SUCCEEDED', 'ACTION_REQUIRED');

-- CreateEnum
CREATE TYPE "LedgerEntryType" AS ENUM ('PAYMENT', 'REFUND', 'PAYOUT', 'COMMISSION', 'PROVIDER_FEE', 'DEBT', 'DEBT_SETTLED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'BOOKING_PAID';
ALTER TYPE "NotificationType" ADD VALUE 'PAYMENT_REFUNDED';
ALTER TYPE "NotificationType" ADD VALUE 'REFUND_SENT';
ALTER TYPE "NotificationType" ADD VALUE 'REFUND_ACTION_REQUIRED';
ALTER TYPE "NotificationType" ADD VALUE 'PAYOUT_SENT';
ALTER TYPE "NotificationType" ADD VALUE 'PAYOUT_ACTION_REQUIRED';
ALTER TYPE "NotificationType" ADD VALUE 'PAYOUT_ACCOUNT_CHANGED';

-- AlterEnum
ALTER TYPE "OtpPurpose" ADD VALUE 'PAYOUT_ACCOUNT_CHANGE';

-- AlterTable
ALTER TABLE "agencies" ALTER COLUMN "created_by_id" DROP NOT NULL;

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "paid_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "renter_id" UUID NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "network" "MobileNetwork",
    "phone" VARCHAR(20),
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "rental_amount" INTEGER NOT NULL,
    "deposit_amount" INTEGER NOT NULL,
    "fee_amount" INTEGER NOT NULL,
    "fee_rate_bps" SMALLINT NOT NULL,
    "fees_paid_by" "FeePayer" NOT NULL,
    "amount" INTEGER NOT NULL,
    "provider" VARCHAR(20) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "provider_reference" VARCHAR(64),
    "payment_url" VARCHAR(500),
    "failure_reason" VARCHAR(120),
    "applied" BOOLEAN NOT NULL DEFAULT false,
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transfers" (
    "id" UUID NOT NULL,
    "dedupe_key" VARCHAR(120) NOT NULL,
    "kind" "TransferKind" NOT NULL,
    "reason" "TransferReason" NOT NULL,
    "status" "TransferStatus" NOT NULL,
    "booking_id" UUID NOT NULL,
    "payment_id" UUID,
    "renter_id" UUID,
    "owner_user_id" UUID,
    "agency_id" UUID,
    "payout_account_id" UUID,
    "network" "MobileNetwork",
    "phone" VARCHAR(20),
    "amount" INTEGER NOT NULL,
    "gross_amount" INTEGER NOT NULL,
    "commission_amount" INTEGER NOT NULL DEFAULT 0,
    "withheld_amount" INTEGER NOT NULL DEFAULT 0,
    "fee_amount" INTEGER NOT NULL,
    "fee_rate_bps" SMALLINT NOT NULL,
    "fees_paid_by" "FeePayer" NOT NULL,
    "part" SMALLINT NOT NULL DEFAULT 1,
    "provider" VARCHAR(20) NOT NULL,
    "idempotency_key" UUID NOT NULL,
    "provider_reference" VARCHAR(64),
    "attempts" SMALLINT NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(3),
    "hold_until" TIMESTAMPTZ(3),
    "waiting_for" VARCHAR(30),
    "failure_reason" VARCHAR(120),
    "sent_at" TIMESTAMPTZ(3),
    "completed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payout_accounts" (
    "id" UUID NOT NULL,
    "owner_user_id" UUID,
    "agency_id" UUID,
    "network" "MobileNetwork" NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "holder_name" VARCHAR(120) NOT NULL,
    "created_by_id" UUID,
    "usable_from" TIMESTAMPTZ(3) NOT NULL,
    "replaced_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payout_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_entries" (
    "id" UUID NOT NULL,
    "type" "LedgerEntryType" NOT NULL,
    "amount" INTEGER NOT NULL,
    "booking_id" UUID,
    "payment_id" UUID,
    "transfer_id" UUID,
    "owner_user_id" UUID,
    "agency_id" UUID,
    "note" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_webhook_deliveries" (
    "id" UUID NOT NULL,
    "provider" VARCHAR(20) NOT NULL,
    "delivery_id" VARCHAR(100) NOT NULL,
    "event" VARCHAR(60),
    "reference" VARCHAR(64),
    "received_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_webhook_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payments_idempotency_key_key" ON "payments"("idempotency_key");

-- CreateIndex
CREATE INDEX "payments_booking_id_created_at_idx" ON "payments"("booking_id", "created_at");

-- CreateIndex
CREATE INDEX "payments_status_created_at_idx" ON "payments"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "payments_provider_provider_reference_key" ON "payments"("provider", "provider_reference");

-- CreateIndex
CREATE UNIQUE INDEX "transfers_dedupe_key_key" ON "transfers"("dedupe_key");

-- CreateIndex
CREATE UNIQUE INDEX "transfers_idempotency_key_key" ON "transfers"("idempotency_key");

-- CreateIndex
CREATE INDEX "transfers_status_next_attempt_at_idx" ON "transfers"("status", "next_attempt_at");

-- CreateIndex
CREATE INDEX "transfers_booking_id_idx" ON "transfers"("booking_id");

-- CreateIndex
CREATE INDEX "transfers_agency_id_created_at_idx" ON "transfers"("agency_id", "created_at");

-- CreateIndex
CREATE INDEX "transfers_owner_user_id_created_at_idx" ON "transfers"("owner_user_id", "created_at");

-- CreateIndex
CREATE INDEX "transfers_renter_id_created_at_idx" ON "transfers"("renter_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "transfers_provider_provider_reference_key" ON "transfers"("provider", "provider_reference");

-- CreateIndex
CREATE INDEX "payout_accounts_agency_id_created_at_idx" ON "payout_accounts"("agency_id", "created_at");

-- CreateIndex
CREATE INDEX "payout_accounts_owner_user_id_created_at_idx" ON "payout_accounts"("owner_user_id", "created_at");

-- CreateIndex
CREATE INDEX "ledger_entries_booking_id_idx" ON "ledger_entries"("booking_id");

-- CreateIndex
CREATE INDEX "ledger_entries_agency_id_type_idx" ON "ledger_entries"("agency_id", "type");

-- CreateIndex
CREATE INDEX "ledger_entries_owner_user_id_type_idx" ON "ledger_entries"("owner_user_id", "type");

-- CreateIndex
CREATE UNIQUE INDEX "payment_webhook_deliveries_provider_delivery_id_key" ON "payment_webhook_deliveries"("provider", "delivery_id");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_renter_id_fkey" FOREIGN KEY ("renter_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_renter_id_fkey" FOREIGN KEY ("renter_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_agency_id_fkey" FOREIGN KEY ("agency_id") REFERENCES "agencies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfers" ADD CONSTRAINT "transfers_payout_account_id_fkey" FOREIGN KEY ("payout_account_id") REFERENCES "payout_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_accounts" ADD CONSTRAINT "payout_accounts_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_accounts" ADD CONSTRAINT "payout_accounts_agency_id_fkey" FOREIGN KEY ("agency_id") REFERENCES "agencies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payout_accounts" ADD CONSTRAINT "payout_accounts_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "transfers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_entries" ADD CONSTRAINT "ledger_entries_agency_id_fkey" FOREIGN KEY ("agency_id") REFERENCES "agencies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Règles de PAIEMENTS.md garanties par la base (montants en francs CFA entiers).
ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amounts_check" CHECK (
    "rental_amount" > 0
    AND "deposit_amount" >= 0
    AND "fee_amount" >= 0
    AND "fee_rate_bps" BETWEEN 0 AND 10000
    AND "fees_paid_by" IN ('PLATFORM', 'RENTER')
    AND "amount" = "rental_amount" + "deposit_amount"
      + CASE WHEN "method" = 'MOBILE_MONEY' AND "fees_paid_by" = 'RENTER' THEN "fee_amount" ELSE 0 END
  ),
  ADD CONSTRAINT "payments_method_check" CHECK (
    ("method" = 'MOBILE_MONEY' AND "network" IS NOT NULL AND "phone" ~ '^\+[0-9]{8,15}$')
    OR ("method" = 'CARD' AND "network" IS NULL)
  ),
  ADD CONSTRAINT "payments_completion_check" CHECK (("status" = 'PENDING') = ("completed_at" IS NULL)),
  ADD CONSTRAINT "payments_applied_check" CHECK (NOT "applied" OR "status" = 'SUCCEEDED');

-- Une seule tentative en cours, et un seul paiement qui confirme la réservation.
CREATE UNIQUE INDEX "payments_one_pending_per_booking" ON "payments" ("booking_id") WHERE "status" = 'PENDING';
CREATE UNIQUE INDEX "payments_one_applied_per_booking" ON "payments" ("booking_id") WHERE "applied";

ALTER TABLE "transfers"
  ADD CONSTRAINT "transfers_kind_check" CHECK (
    ("kind" = 'REFUND' AND "reason" IN ('CANCELLATION', 'OVERPAYMENT', 'DEPOSIT_RETURN')
      AND "renter_id" IS NOT NULL AND "owner_user_id" IS NULL AND "agency_id" IS NULL
      AND "fees_paid_by" = 'PLATFORM' AND "commission_amount" = 0 AND "withheld_amount" = 0)
    OR ("kind" = 'PAYOUT' AND "reason" IN ('DEPARTURE', 'LATE_CANCELLATION')
      AND "renter_id" IS NULL AND num_nonnulls("owner_user_id", "agency_id") = 1
      AND "fees_paid_by" IN ('PLATFORM', 'BENEFICIARY'))
  ),
  ADD CONSTRAINT "transfers_amounts_check" CHECK (
    "amount" >= 0
    AND "commission_amount" >= 0
    AND "withheld_amount" >= 0
    AND "fee_amount" >= 0
    AND "fee_rate_bps" BETWEEN 0 AND 10000
    AND "part" >= 1
    AND "amount" = "gross_amount" - "commission_amount" - "withheld_amount"
      - CASE WHEN "fees_paid_by" = 'BENEFICIARY' THEN "fee_amount" ELSE 0 END
  ),
  ADD CONSTRAINT "transfers_recipient_check" CHECK (
    "status" = 'WAITING' OR "amount" = 0
    OR ("network" IS NOT NULL AND "phone" ~ '^\+[0-9]{8,15}$')
  ),
  ADD CONSTRAINT "transfers_sent_check" CHECK (
    "status" NOT IN ('SENT', 'SUCCEEDED') OR "amount" = 0 OR "provider_reference" IS NOT NULL
  );

ALTER TABLE "payout_accounts"
  ADD CONSTRAINT "payout_accounts_beneficiary_check" CHECK (num_nonnulls("owner_user_id", "agency_id") = 1),
  ADD CONSTRAINT "payout_accounts_phone_check" CHECK ("phone" ~ '^\+[0-9]{8,15}$');

-- Un seul compte en service par bénéficiaire.
CREATE UNIQUE INDEX "payout_accounts_one_active_per_agency" ON "payout_accounts" ("agency_id") WHERE "replaced_at" IS NULL AND "agency_id" IS NOT NULL;
CREATE UNIQUE INDEX "payout_accounts_one_active_per_owner" ON "payout_accounts" ("owner_user_id") WHERE "replaced_at" IS NULL AND "owner_user_id" IS NOT NULL;

ALTER TABLE "ledger_entries"
  ADD CONSTRAINT "ledger_entries_amount_check" CHECK ("amount" > 0);
