-- CreateEnum
CREATE TYPE "AgencyStatus" AS ENUM ('PENDING_VERIFICATION', 'VERIFIED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "AgencyRole" AS ENUM ('MANAGER', 'STAFF');

-- CreateTable
CREATE TABLE "agencies" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "phone" VARCHAR(16) NOT NULL,
    "email" VARCHAR(254),
    "city" VARCHAR(80) NOT NULL,
    "country_code" CHAR(2) NOT NULL DEFAULT 'BJ',
    "status" "AgencyStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "agencies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agency_members" (
    "agency_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "AgencyRole" NOT NULL,
    "invited_by_id" UUID,
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agency_members_pkey" PRIMARY KEY ("agency_id","user_id")
);

-- CreateTable
CREATE TABLE "agency_invitations" (
    "id" UUID NOT NULL,
    "agency_id" UUID NOT NULL,
    "phone" VARCHAR(16) NOT NULL,
    "role" "AgencyRole" NOT NULL,
    "invited_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "declined_at" TIMESTAMPTZ(3),
    "revoked_at" TIMESTAMPTZ(3),

    CONSTRAINT "agency_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agency_members_user_id_idx" ON "agency_members"("user_id");

-- CreateIndex
CREATE INDEX "agency_invitations_phone_idx" ON "agency_invitations"("phone");

-- CreateIndex
CREATE INDEX "agency_invitations_agency_id_idx" ON "agency_invitations"("agency_id");

-- AddForeignKey
ALTER TABLE "agency_members" ADD CONSTRAINT "agency_members_agency_id_fkey" FOREIGN KEY ("agency_id") REFERENCES "agencies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agency_members" ADD CONSTRAINT "agency_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agency_invitations" ADD CONSTRAINT "agency_invitations_agency_id_fkey" FOREIGN KEY ("agency_id") REFERENCES "agencies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Contraintes métier (défense en profondeur)
ALTER TABLE "agencies"
  ADD CONSTRAINT "agencies_name_not_blank_check" CHECK (length(btrim("name")) >= 2),
  ADD CONSTRAINT "agencies_phone_e164_check" CHECK ("phone" ~ '^\+[1-9][0-9]{7,14}$'),
  ADD CONSTRAINT "agencies_email_normalized_check" CHECK ("email" IS NULL OR "email" = lower(btrim("email"))),
  ADD CONSTRAINT "agencies_country_code_check" CHECK ("country_code" ~ '^[A-Z]{2}$');

ALTER TABLE "agency_invitations"
  ADD CONSTRAINT "agency_invitations_phone_e164_check" CHECK ("phone" ~ '^\+[1-9][0-9]{7,14}$'),
  ADD CONSTRAINT "agency_invitations_expiry_check" CHECK ("expires_at" > "created_at"),
  ADD CONSTRAINT "agency_invitations_single_outcome_check"
    CHECK (num_nonnulls("accepted_at", "declined_at", "revoked_at") <= 1);

-- Une seule invitation en attente par agence et par numéro
CREATE UNIQUE INDEX "agency_invitations_pending_unique"
  ON "agency_invitations" ("agency_id", "phone")
  WHERE "accepted_at" IS NULL AND "declined_at" IS NULL AND "revoked_at" IS NULL;
