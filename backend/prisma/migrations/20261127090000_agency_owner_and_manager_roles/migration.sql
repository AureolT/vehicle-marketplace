-- Le rôle Gestionnaire (STAFF) est supprimé : ses membres et ses invitations sont retirés.
DELETE FROM "agency_members" WHERE "role" = 'STAFF';
DELETE FROM "agency_invitations" WHERE "role" = 'STAFF';

CREATE TYPE "AgencyRole_new" AS ENUM ('OWNER', 'MANAGER');
ALTER TABLE "agency_members" ALTER COLUMN "role" TYPE "AgencyRole_new" USING ("role"::text::"AgencyRole_new");
ALTER TABLE "agency_invitations" ALTER COLUMN "role" TYPE "AgencyRole_new" USING ("role"::text::"AgencyRole_new");
DROP TYPE "AgencyRole";
ALTER TYPE "AgencyRole_new" RENAME TO "AgencyRole";

-- Un membre peut cumuler plusieurs rôles (titulaire et gérant) : une ligne par rôle.
ALTER TABLE "agency_members"
  DROP CONSTRAINT "agency_members_pkey",
  ADD CONSTRAINT "agency_members_pkey" PRIMARY KEY ("agency_id", "user_id", "role");

-- Titulaire de chaque agence existante : son créateur s'il en est encore membre, sinon le plus ancien gérant.
INSERT INTO "agency_members" ("agency_id", "user_id", "role", "joined_at")
SELECT DISTINCT ON (m."agency_id") m."agency_id", m."user_id", 'OWNER', m."joined_at"
FROM "agency_members" m
JOIN "agencies" a ON a."id" = m."agency_id"
ORDER BY m."agency_id", (m."user_id" = a."created_by_id") DESC, m."joined_at" ASC;

CREATE UNIQUE INDEX "agency_members_single_owner" ON "agency_members" ("agency_id") WHERE "role" = 'OWNER';

ALTER TABLE "agency_invitations"
  ADD CONSTRAINT "agency_invitations_role_check" CHECK ("role" <> 'OWNER');

ALTER TYPE "OtpPurpose" ADD VALUE 'AGENCY_OWNERSHIP_TRANSFER';
