CREATE TYPE "VehiclePhotoView" AS ENUM ('FRONT', 'BACK', 'SIDE', 'INTERIOR', 'OTHER');

CREATE TABLE "vehicle_photos" (
    "id" UUID NOT NULL,
    "vehicle_id" UUID NOT NULL,
    "view" "VehiclePhotoView" NOT NULL,
    "position" SMALLINT NOT NULL,
    "content_type" VARCHAR(100) NOT NULL,
    "size" INTEGER NOT NULL,
    "storage_key" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vehicle_photos_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "vehicle_photos_storage_key_key" ON "vehicle_photos"("storage_key");

ALTER TABLE "vehicle_photos" ADD CONSTRAINT "vehicle_photos_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "vehicles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "vehicle_photos"
  ADD CONSTRAINT "vehicle_photos_position_check" CHECK ("position" BETWEEN 0 AND 14),
  ADD CONSTRAINT "vehicle_photos_size_check" CHECK ("size" > 0 AND "size" <= 8388608),
  ADD CONSTRAINT "vehicle_photos_content_type_check"
    CHECK ("content_type" IN ('image/jpeg', 'image/png', 'image/webp')),
  -- Positions de 0 à 14 et uniques par annonce : 15 photos au plus. Vérifiée en fin de transaction pour
  -- permettre de réordonner les photos.
  ADD CONSTRAINT "vehicle_photos_vehicle_id_position_key" UNIQUE ("vehicle_id", "position")
    DEFERRABLE INITIALLY DEFERRED;
