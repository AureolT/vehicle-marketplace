-- AlterEnum
ALTER TYPE "AgencyRole" ADD VALUE 'DRIVER';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'MISSION_ASSIGNED';
ALTER TYPE "NotificationType" ADD VALUE 'MISSION_REMOVED';
ALTER TYPE "NotificationType" ADD VALUE 'AGENCY_DRIVER_LEFT';

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "driver_id" UUID;

-- CreateIndex
CREATE INDEX "bookings_driver_id_starts_on_idx" ON "bookings"("driver_id", "starts_on");

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_driver_id_fkey" FOREIGN KEY ("driver_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Un chauffeur n'est affecté qu'à une location avec chauffeur d'une agence, et jamais à deux missions
-- actives qui se chevauchent.
ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_driver_assignment_check"
    CHECK ("driver_id" IS NULL OR ("with_driver" AND "agency_id" IS NOT NULL)),
  ADD CONSTRAINT "bookings_driver_no_overlap"
    EXCLUDE USING gist ("driver_id" WITH =, daterange("starts_on", "ends_on", '[]') WITH &&)
    WHERE ("driver_id" IS NOT NULL AND "status" IN ('ACCEPTED', 'CONFIRMED', 'IN_PROGRESS'));
