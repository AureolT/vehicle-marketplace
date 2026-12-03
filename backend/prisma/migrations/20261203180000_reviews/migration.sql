-- CreateEnum
CREATE TYPE "ReviewSide" AS ENUM ('RENTER', 'OWNER');

-- CreateEnum
CREATE TYPE "ReviewReportReason" AS ENUM ('ABUSIVE', 'PERSONAL_DATA', 'OFF_TOPIC', 'FAKE');

-- CreateEnum
CREATE TYPE "EmailFamily" AS ENUM ('REMINDERS', 'REVIEWS');

-- CreateEnum
CREATE TYPE "ReminderKind" AS ENUM ('RESPONSE', 'PAYMENT', 'DEPARTURE', 'RETURN', 'REVIEW_RENTER', 'REVIEW_OWNER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'REVIEW_INVITATION';
ALTER TYPE "NotificationType" ADD VALUE 'REVIEW_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'REVIEW_PUBLISHED';
ALTER TYPE "NotificationType" ADD VALUE 'BOOKING_RESPONSE_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'PAYMENT_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'DEPARTURE_REMINDER';
ALTER TYPE "NotificationType" ADD VALUE 'RETURN_REMINDER';

-- CreateTable
CREATE TABLE "reviews" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "side" "ReviewSide" NOT NULL,
    "author_id" UUID,
    "rating" SMALLINT NOT NULL,
    "vehicle_rating" SMALLINT NOT NULL,
    "punctuality_rating" SMALLINT NOT NULL,
    "communication_rating" SMALLINT NOT NULL,
    "comment" VARCHAR(1000),
    "published_at" TIMESTAMPTZ(3),
    "hidden_at" TIMESTAMPTZ(3),
    "moderated_comment" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reviews_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_reports" (
    "id" UUID NOT NULL,
    "review_id" UUID NOT NULL,
    "reporter_id" UUID NOT NULL,
    "reason" "ReviewReportReason" NOT NULL,
    "comment" VARCHAR(500),
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_opt_outs" (
    "user_id" UUID NOT NULL,
    "family" "EmailFamily" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_opt_outs_pkey" PRIMARY KEY ("user_id","family")
);

-- CreateTable
CREATE TABLE "booking_reminders" (
    "booking_id" UUID NOT NULL,
    "kind" "ReminderKind" NOT NULL,
    "sent_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_reminders_pkey" PRIMARY KEY ("booking_id","kind")
);

-- CreateIndex
CREATE INDEX "reviews_side_published_at_idx" ON "reviews"("side", "published_at");

-- CreateIndex
CREATE UNIQUE INDEX "reviews_booking_id_side_key" ON "reviews"("booking_id", "side");

-- CreateIndex
CREATE INDEX "review_reports_resolved_at_created_at_idx" ON "review_reports"("resolved_at", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "review_reports_review_id_reporter_id_key" ON "review_reports"("review_id", "reporter_id");

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "reviews"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_opt_outs" ADD CONSTRAINT "email_opt_outs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_reminders" ADD CONSTRAINT "booking_reminders_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Règles d'AVIS.md garanties par la base.
ALTER TABLE "reviews"
  ADD CONSTRAINT "reviews_ratings_check" CHECK (
    "rating" BETWEEN 1 AND 5 AND "vehicle_rating" BETWEEN 1 AND 5
    AND "punctuality_rating" BETWEEN 1 AND 5 AND "communication_rating" BETWEEN 1 AND 5
  ),
  ADD CONSTRAINT "reviews_comment_check" CHECK (
    ("comment" IS NULL OR btrim("comment") <> '')
    AND ("moderated_comment" IS NULL OR btrim("moderated_comment") <> '')
  ),
  -- La modération (phase 9) ne porte que sur un avis publié.
  ADD CONSTRAINT "reviews_moderation_check" CHECK (
    "published_at" IS NOT NULL OR ("hidden_at" IS NULL AND "moderated_comment" IS NULL)
  );

ALTER TABLE "review_reports"
  ADD CONSTRAINT "review_reports_comment_check" CHECK ("comment" IS NULL OR btrim("comment") <> '');

-- Un avis porte sur une location qui a eu lieu : réservation terminée après un départ signé.
CREATE FUNCTION "reviews_booking_completed"() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM "bookings"
    WHERE "id" = NEW."booking_id" AND "status"::text = 'COMPLETED' AND "started_at" IS NOT NULL
  ) THEN
    RAISE EXCEPTION 'Avis sur une location qui n''est pas terminée' USING ERRCODE = 'check_violation',
      CONSTRAINT = 'reviews_booking_completed';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "reviews_booking_completed"
  BEFORE INSERT ON "reviews"
  FOR EACH ROW EXECUTE FUNCTION "reviews_booking_completed"();
