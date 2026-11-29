ALTER TABLE "vehicle_photos" ADD COLUMN     "thumbnail_size" INTEGER,
ADD COLUMN     "thumbnail_storage_key" VARCHAR(255);

CREATE UNIQUE INDEX "vehicle_photos_thumbnail_storage_key_key" ON "vehicle_photos"("thumbnail_storage_key");


-- Miniature créée dans le navigateur à l'envoi : petite (300 Ko au plus), facultative pour les photos plus anciennes.
ALTER TABLE "vehicle_photos"
  ADD CONSTRAINT "vehicle_photos_thumbnail_check"
    CHECK (("thumbnail_storage_key" IS NULL) = ("thumbnail_size" IS NULL)
       AND ("thumbnail_size" IS NULL OR "thumbnail_size" BETWEEN 1 AND 307200));
