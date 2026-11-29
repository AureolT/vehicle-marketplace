ALTER TABLE "verification_requests" ADD COLUMN     "inspection_expires_on" DATE,
ADD COLUMN     "insurance_expires_on" DATE,
ADD COLUMN     "vehicle_id" UUID;

CREATE INDEX "verification_requests_vehicle_id_submitted_at_idx" ON "verification_requests"("vehicle_id", "submitted_at");

ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Dossier d'un véhicule : carte grise, assurance et visite technique, avec leurs dates d'expiration.
ALTER TABLE "verification_requests"
  DROP CONSTRAINT "verification_requests_document_type_check",
  ADD CONSTRAINT "verification_requests_document_type_check"
    CHECK (
      ("kind" = 'IDENTITY' AND "document_type" IN ('NATIONAL_ID_CARD', 'CIP', 'PASSPORT'))
      OR ("kind" = 'DRIVER_LICENSE'
          AND "document_type" IN ('BENIN_DRIVER_LICENSE', 'INTERNATIONAL_DRIVER_LICENSE'))
      OR ("kind" IN ('AGENCY', 'VEHICLE') AND "document_type" IS NULL)
    ),
  ADD CONSTRAINT "verification_requests_vehicle_check"
    CHECK (("kind" = 'VEHICLE') = ("vehicle_id" IS NOT NULL)),
  ADD CONSTRAINT "verification_requests_vehicle_dates_check"
    CHECK (("kind" = 'VEHICLE') = ("insurance_expires_on" IS NOT NULL)
       AND ("kind" = 'VEHICLE') = ("inspection_expires_on" IS NOT NULL));

-- Un dossier en attente par personne et par pièce ; un propriétaire peut en revanche faire vérifier
-- plusieurs véhicules en même temps.
DROP INDEX "verification_requests_one_pending_per_person";
CREATE UNIQUE INDEX "verification_requests_one_pending_per_person"
  ON "verification_requests"("applicant_id", "kind")
  WHERE "status" = 'PENDING' AND "kind" IN ('IDENTITY', 'DRIVER_LICENSE');

CREATE UNIQUE INDEX "verification_requests_one_pending_per_vehicle"
  ON "verification_requests"("vehicle_id")
  WHERE "status" = 'PENDING' AND "kind" = 'VEHICLE';
