CREATE TYPE "VerificationKind" AS ENUM ('IDENTITY', 'DRIVER_LICENSE', 'AGENCY');

CREATE TYPE "VerificationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TYPE "VerificationDocumentType" AS ENUM ('NATIONAL_ID_CARD', 'CIP', 'PASSPORT', 'BENIN_DRIVER_LICENSE', 'INTERNATIONAL_DRIVER_LICENSE');

CREATE TYPE "VerificationDocumentRole" AS ENUM ('FRONT', 'BACK', 'SELFIE', 'RCCM', 'IFU');

CREATE TYPE "VerificationRejectionReason" AS ENUM ('UNREADABLE', 'EXPIRED', 'SELFIE_MISMATCH', 'INCOMPLETE', 'DOCUMENT_NOT_ACCEPTED', 'OTHER');

CREATE TABLE "verification_requests" (
    "id" UUID NOT NULL,
    "kind" "VerificationKind" NOT NULL,
    "status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "applicant_id" UUID NOT NULL,
    "agency_id" UUID,
    "document_type" "VerificationDocumentType",
    "document_expires_on" DATE,
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "rejection_reason" "VerificationRejectionReason",
    "reviewer_note" VARCHAR(500),

    CONSTRAINT "verification_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "verification_documents" (
    "request_id" UUID NOT NULL,
    "role" "VerificationDocumentRole" NOT NULL,
    "file_id" UUID NOT NULL,

    CONSTRAINT "verification_documents_pkey" PRIMARY KEY ("request_id","role")
);

CREATE INDEX "verification_requests_applicant_id_kind_submitted_at_idx" ON "verification_requests"("applicant_id", "kind", "submitted_at");

CREATE INDEX "verification_requests_agency_id_submitted_at_idx" ON "verification_requests"("agency_id", "submitted_at");

CREATE INDEX "verification_requests_status_submitted_at_idx" ON "verification_requests"("status", "submitted_at");

CREATE INDEX "verification_documents_file_id_idx" ON "verification_documents"("file_id");

ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_applicant_id_fkey" FOREIGN KEY ("applicant_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "verification_requests" ADD CONSTRAINT "verification_requests_agency_id_fkey" FOREIGN KEY ("agency_id") REFERENCES "agencies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "verification_documents" ADD CONSTRAINT "verification_documents_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "verification_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "verification_documents" ADD CONSTRAINT "verification_documents_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "stored_files"("id") ON DELETE NO ACTION ON UPDATE CASCADE;


-- Règles métier des dossiers de vérification, garanties aussi par la base.
ALTER TABLE "verification_requests"
  ADD CONSTRAINT "verification_requests_agency_check"
    CHECK (("kind" = 'AGENCY') = ("agency_id" IS NOT NULL)),
  ADD CONSTRAINT "verification_requests_document_type_check"
    CHECK (
      ("kind" = 'IDENTITY' AND "document_type" IN ('NATIONAL_ID_CARD', 'CIP', 'PASSPORT'))
      OR ("kind" = 'DRIVER_LICENSE'
          AND "document_type" IN ('BENIN_DRIVER_LICENSE', 'INTERNATIONAL_DRIVER_LICENSE'))
      OR ("kind" = 'AGENCY' AND "document_type" IS NULL)
    ),
  ADD CONSTRAINT "verification_requests_review_check"
    CHECK (("status" = 'PENDING') = ("reviewed_at" IS NULL)),
  ADD CONSTRAINT "verification_requests_rejection_check"
    CHECK (("status" = 'REJECTED') = ("rejection_reason" IS NOT NULL)),
  ADD CONSTRAINT "verification_requests_note_check"
    CHECK ("rejection_reason" <> 'OTHER' OR length(trim("reviewer_note")) > 0);

CREATE UNIQUE INDEX "verification_requests_one_pending_per_person"
  ON "verification_requests"("applicant_id", "kind")
  WHERE "status" = 'PENDING' AND "kind" <> 'AGENCY';

CREATE UNIQUE INDEX "verification_requests_one_pending_per_agency"
  ON "verification_requests"("agency_id")
  WHERE "status" = 'PENDING' AND "kind" = 'AGENCY';
