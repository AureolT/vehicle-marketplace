-- CreateEnum
CREATE TYPE "DisputeReason" AS ENUM ('DEPOSIT', 'VEHICLE_PROBLEM', 'RENTER_NO_SHOW', 'LATE_RETURN', 'OTHER');

-- CreateEnum
CREATE TYPE "DisputeStatus" AS ENUM ('OPEN', 'IN_REVIEW', 'RESOLVED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "DisputeAuthor" AS ENUM ('RENTER', 'OWNER', 'OPERATOR');

-- AlterEnum
ALTER TYPE "BookingCancelReason" ADD VALUE 'RENTER_NO_SHOW';

-- AlterEnum
ALTER TYPE "LedgerEntryType" ADD VALUE 'COMMISSION_REFUND';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'DISPUTE_OPENED';
ALTER TYPE "NotificationType" ADD VALUE 'DISPUTE_MESSAGE';
ALTER TYPE "NotificationType" ADD VALUE 'DISPUTE_WITHDRAWN';
ALTER TYPE "NotificationType" ADD VALUE 'DISPUTE_RESOLVED';
ALTER TYPE "NotificationType" ADD VALUE 'REVIEW_MODERATED';
ALTER TYPE "NotificationType" ADD VALUE 'REVIEW_REPORT_CLOSED';
ALTER TYPE "NotificationType" ADD VALUE 'VEHICLE_REINSTATED';
ALTER TYPE "NotificationType" ADD VALUE 'ACCOUNT_SUSPENDED';
ALTER TYPE "NotificationType" ADD VALUE 'ACCOUNT_REACTIVATED';

-- AlterEnum
ALTER TYPE "PaymentStatus" ADD VALUE 'SET_ASIDE';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "TransferReason" ADD VALUE 'DISPUTE_REFUND';
ALTER TYPE "TransferReason" ADD VALUE 'DISPUTE_PAYOUT';
ALTER TYPE "TransferReason" ADD VALUE 'SET_ASIDE_REFUND';

-- AlterTable
ALTER TABLE "payments" ADD COLUMN     "received_amount" INTEGER,
ADD COLUMN     "received_currency" CHAR(3);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "suspended_at" TIMESTAMPTZ(3),
ADD COLUMN     "suspension_reason" VARCHAR(500);

-- CreateTable
CREATE TABLE "disputes" (
    "id" UUID NOT NULL,
    "reference" VARCHAR(12) NOT NULL,
    "booking_id" UUID NOT NULL,
    "opened_by" "BookingParty" NOT NULL,
    "opened_by_id" UUID,
    "automatic" BOOLEAN NOT NULL DEFAULT false,
    "reason" "DisputeReason" NOT NULL,
    "status" "DisputeStatus" NOT NULL DEFAULT 'OPEN',
    "description" VARCHAR(2000) NOT NULL,
    "contested_amount" INTEGER NOT NULL DEFAULT 0,
    "respond_by" TIMESTAMPTZ(3) NOT NULL,
    "decide_by" TIMESTAMPTZ(3) NOT NULL,
    "responded_at" TIMESTAMPTZ(3),
    "review_started_at" TIMESTAMPTZ(3),
    "withdrawn_at" TIMESTAMPTZ(3),
    "resolved_at" TIMESTAMPTZ(3),
    "resolved_by_id" UUID,
    "decision" VARCHAR(2000),
    "deposit_to_owner_amount" INTEGER,
    "deposit_to_renter_amount" INTEGER,
    "renter_refund_amount" INTEGER,
    "commission_refund_amount" INTEGER,
    "payout_reduction_amount" INTEGER,
    "owner_debt_amount" INTEGER,
    "owner_payout_amount" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "disputes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispute_messages" (
    "id" UUID NOT NULL,
    "dispute_id" UUID NOT NULL,
    "author_id" UUID,
    "author_role" "DisputeAuthor" NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dispute_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispute_files" (
    "id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "content_type" VARCHAR(100) NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "storage_key" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dispute_files_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "disputes_reference_key" ON "disputes"("reference");

-- CreateIndex
CREATE INDEX "disputes_booking_id_created_at_idx" ON "disputes"("booking_id", "created_at");

-- CreateIndex
CREATE INDEX "disputes_status_decide_by_idx" ON "disputes"("status", "decide_by");

-- CreateIndex
CREATE INDEX "disputes_status_respond_by_idx" ON "disputes"("status", "respond_by");

-- CreateIndex
CREATE INDEX "dispute_messages_dispute_id_created_at_idx" ON "dispute_messages"("dispute_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "dispute_files_storage_key_key" ON "dispute_files"("storage_key");

-- CreateIndex
CREATE INDEX "dispute_files_message_id_idx" ON "dispute_files"("message_id");

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_opened_by_id_fkey" FOREIGN KEY ("opened_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispute_messages" ADD CONSTRAINT "dispute_messages_dispute_id_fkey" FOREIGN KEY ("dispute_id") REFERENCES "disputes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispute_messages" ADD CONSTRAINT "dispute_messages_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "dispute_files" ADD CONSTRAINT "dispute_files_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "dispute_messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Règles d'ADMINISTRATION.md garanties par la base.

-- Un seul litige ouvert (en attente de réponse ou en analyse) par réservation.
CREATE UNIQUE INDEX "disputes_one_open_per_booking" ON "disputes"("booking_id")
  WHERE "status" IN ('OPEN', 'IN_REVIEW');

ALTER TABLE "disputes"
  ADD CONSTRAINT "disputes_reference_check" CHECK ("reference" ~ '^LIT-[0-9A-Z]{6}$'),
  ADD CONSTRAINT "disputes_text_check" CHECK (
    btrim("description") <> '' AND ("decision" IS NULL OR btrim("decision") <> '')
  ),
  ADD CONSTRAINT "disputes_amounts_check" CHECK (
    "contested_amount" >= 0
    AND COALESCE("deposit_to_owner_amount", 0) >= 0
    AND COALESCE("deposit_to_renter_amount", 0) >= 0
    AND COALESCE("renter_refund_amount", 0) >= 0
    AND COALESCE("commission_refund_amount", 0) >= 0
    AND COALESCE("payout_reduction_amount", 0) >= 0
    AND COALESCE("owner_debt_amount", 0) >= 0
    AND COALESCE("owner_payout_amount", 0) >= 0
  ),
  -- Un litige automatique naît d'une retenue contestée par le locataire ; seul le loueur signale
  -- un locataire absent.
  ADD CONSTRAINT "disputes_opener_check" CHECK (
    (NOT "automatic" OR ("reason" = 'DEPOSIT' AND "opened_by" = 'RENTER'))
    AND ("reason" <> 'RENTER_NO_SHOW' OR "opened_by" = 'OWNER')
  ),
  -- Une décision porte son explication et ses montants ; un retrait n'en a pas.
  ADD CONSTRAINT "disputes_status_check" CHECK (
    CASE "status"
      WHEN 'RESOLVED' THEN "resolved_at" IS NOT NULL AND "decision" IS NOT NULL
        AND "withdrawn_at" IS NULL
        AND "deposit_to_owner_amount" IS NOT NULL AND "deposit_to_renter_amount" IS NOT NULL
        AND "renter_refund_amount" IS NOT NULL AND "commission_refund_amount" IS NOT NULL
        AND "payout_reduction_amount" IS NOT NULL AND "owner_debt_amount" IS NOT NULL
        AND "owner_payout_amount" IS NOT NULL
      WHEN 'WITHDRAWN' THEN "withdrawn_at" IS NOT NULL AND "resolved_at" IS NULL
        AND "decision" IS NULL
      ELSE "resolved_at" IS NULL AND "withdrawn_at" IS NULL AND "decision" IS NULL
    END
  ),
  -- Le loueur déjà payé rend sa part du remboursement (versement réduit ou dette), Dohoun la sienne
  -- (commission) : ensemble, le remboursement décidé. Locataire absent : rien n'a été versé, le
  -- remboursement vient du prix encore conservé et seul ce cas verse le reste au loueur.
  ADD CONSTRAINT "disputes_refund_split_check" CHECK (
    "renter_refund_amount" IS NULL
    OR ("reason" = 'RENTER_NO_SHOW' AND "commission_refund_amount" = 0
      AND "payout_reduction_amount" = 0 AND "owner_debt_amount" = 0)
    OR ("reason" <> 'RENTER_NO_SHOW' AND "owner_payout_amount" = 0
      AND "renter_refund_amount" = "commission_refund_amount" + "payout_reduction_amount" + "owner_debt_amount")
  );

ALTER TABLE "dispute_messages"
  ADD CONSTRAINT "dispute_messages_body_check" CHECK (btrim("body") <> '');

ALTER TABLE "dispute_files"
  ADD CONSTRAINT "dispute_files_size_check" CHECK ("size" > 0);

-- Raisons de virement ajoutées : remboursement décidé lors d'un litige ou d'un paiement mis de côté,
-- versement au loueur pour un locataire absent.
ALTER TABLE "transfers" DROP CONSTRAINT "transfers_kind_check";
ALTER TABLE "transfers"
  ADD CONSTRAINT "transfers_kind_check" CHECK (
    ("kind" = 'REFUND'
      AND "reason"::text IN ('CANCELLATION', 'OVERPAYMENT', 'DEPOSIT_RETURN', 'DISPUTE_REFUND', 'SET_ASIDE_REFUND')
      AND "renter_id" IS NOT NULL AND "owner_user_id" IS NULL AND "agency_id" IS NULL
      AND "fees_paid_by" = 'PLATFORM' AND "commission_amount" = 0 AND "withheld_amount" = 0)
    OR ("kind" = 'PAYOUT'
      AND "reason"::text IN ('DEPARTURE', 'LATE_CANCELLATION', 'DEPOSIT_RETENTION', 'DISPUTE_PAYOUT')
      AND "renter_id" IS NULL AND num_nonnulls("owner_user_id", "agency_id") = 1
      AND "fees_paid_by" IN ('PLATFORM', 'BENEFICIARY')
      AND ("reason"::text <> 'DEPOSIT_RETENTION' OR "commission_amount" = 0))
  );

-- Un paiement mis de côté garde le montant et la devise reçus, et ne confirme jamais la réservation.
ALTER TABLE "payments"
  ADD CONSTRAINT "payments_set_aside_check" CHECK (
    "status"::text <> 'SET_ASIDE'
    OR ("received_amount" IS NOT NULL AND "received_currency" IS NOT NULL AND NOT "applied")
  );

ALTER TABLE "users"
  ADD CONSTRAINT "users_suspension_reason_check" CHECK (
    "suspension_reason" IS NULL OR btrim("suspension_reason") <> ''
  );
