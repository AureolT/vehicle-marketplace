-- AlterTable
ALTER TABLE "users" ADD COLUMN     "invitation_code_id" UUID;

-- CreateTable
CREATE TABLE "invitation_codes" (
    "id" UUID NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "code_hash" CHAR(64) NOT NULL,
    "hint" CHAR(4) NOT NULL,
    "max_uses" SMALLINT NOT NULL,
    "used_count" SMALLINT NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "disabled_at" TIMESTAMPTZ(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitation_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "invitation_codes_code_hash_key" ON "invitation_codes"("code_hash");

-- CreateIndex
CREATE INDEX "invitation_codes_created_at_idx" ON "invitation_codes"("created_at");

-- CreateIndex
CREATE INDEX "users_invitation_code_id_idx" ON "users"("invitation_code_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_invitation_code_id_fkey" FOREIGN KEY ("invitation_code_id") REFERENCES "invitation_codes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitation_codes" ADD CONSTRAINT "invitation_codes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Utilisations entre 0 et la limite (1 à 1 000) ; libellé non vide.
ALTER TABLE "invitation_codes"
  ADD CONSTRAINT "invitation_codes_uses_check" CHECK ("max_uses" BETWEEN 1 AND 1000 AND "used_count" BETWEEN 0 AND "max_uses"),
  ADD CONSTRAINT "invitation_codes_label_check" CHECK (btrim("label") <> '');
