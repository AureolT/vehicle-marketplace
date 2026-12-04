-- CreateEnum
CREATE TYPE "DataExportStatus" AS ENUM ('PENDING', 'READY', 'FAILED', 'EXPIRED');

-- AlterEnum
ALTER TYPE "NotificationType" ADD VALUE 'DATA_EXPORT_READY';
ALTER TYPE "NotificationType" ADD VALUE 'ACCOUNT_DELETION_REQUESTED';
ALTER TYPE "NotificationType" ADD VALUE 'ACCOUNT_DELETION_CANCELLED';

-- AlterEnum
ALTER TYPE "OtpPurpose" ADD VALUE 'ACCOUNT_DELETION';

-- AlterEnum
ALTER TYPE "UserStatus" ADD VALUE 'DELETED';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "deletion_requested_at" TIMESTAMPTZ(3),
ADD COLUMN     "erased_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "data_exports" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "requested_by_id" UUID,
    "status" "DataExportStatus" NOT NULL DEFAULT 'PENDING',
    "storage_key" VARCHAR(255),
    "size" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ready_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3),
    "downloaded_at" TIMESTAMPTZ(3),

    CONSTRAINT "data_exports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "data_exports_storage_key_key" ON "data_exports"("storage_key");

-- CreateIndex
CREATE INDEX "data_exports_user_id_created_at_idx" ON "data_exports"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "data_exports_status_expires_at_idx" ON "data_exports"("status", "expires_at");

-- CreateIndex
CREATE INDEX "users_status_deletion_requested_at_idx" ON "users"("status", "deletion_requested_at");

-- Une seule copie en préparation par compte (CU-DON-01).
CREATE UNIQUE INDEX "data_exports_one_pending_per_user" ON "data_exports"("user_id") WHERE "status" = 'PENDING';

-- AddForeignKey
ALTER TABLE "data_exports" ADD CONSTRAINT "data_exports_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_exports" ADD CONSTRAINT "data_exports_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Compte effacé (CU-DON-01) : les pièces comptables gardent un numéro masqué (indicatif et 2 derniers
-- chiffres, par exemple +229•••••••42).
ALTER TABLE "payments" DROP CONSTRAINT "payments_method_check",
  ADD CONSTRAINT "payments_method_check" CHECK (
    ("method" = 'MOBILE_MONEY' AND "network" IS NOT NULL
      AND ("phone" ~ '^\+[0-9]{8,15}$' OR "phone" ~ '^\+[0-9]{3}•{3,10}[0-9]{2}$'))
    OR ("method" = 'CARD' AND "network" IS NULL)
  );

ALTER TABLE "transfers" DROP CONSTRAINT "transfers_recipient_check",
  ADD CONSTRAINT "transfers_recipient_check" CHECK (
    "status" = 'WAITING' OR "amount" = 0
    OR ("network" IS NOT NULL
      AND ("phone" ~ '^\+[0-9]{8,15}$' OR "phone" ~ '^\+[0-9]{3}•{3,10}[0-9]{2}$'))
  );

ALTER TABLE "payout_accounts" DROP CONSTRAINT "payout_accounts_phone_check",
  ADD CONSTRAINT "payout_accounts_phone_check" CHECK (
    "phone" ~ '^\+[0-9]{8,15}$' OR "phone" ~ '^\+[0-9]{3}•{3,10}[0-9]{2}$'
  );
