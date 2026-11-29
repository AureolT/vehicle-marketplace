
ALTER TYPE "NotificationType" ADD VALUE 'VEHICLE_DOCUMENT_EXPIRING';
ALTER TYPE "NotificationType" ADD VALUE 'VEHICLE_SUSPENDED';

ALTER TABLE "verification_requests" ADD COLUMN     "inspection_reminded_at" TIMESTAMPTZ(3),
ADD COLUMN     "insurance_reminded_at" TIMESTAMPTZ(3);

-- Les rappels d'échéance ne concernent que les documents d'un véhicule.
ALTER TABLE "verification_requests"
  ADD CONSTRAINT "verification_requests_reminders_check"
    CHECK ("kind" = 'VEHICLE' OR ("insurance_reminded_at" IS NULL AND "inspection_reminded_at" IS NULL));
