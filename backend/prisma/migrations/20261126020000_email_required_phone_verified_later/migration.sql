ALTER TYPE "OtpPurpose" RENAME VALUE 'SIGNUP' TO 'PHONE_VERIFICATION';

ALTER TABLE "users"
  ALTER COLUMN "email" SET NOT NULL,
  ALTER COLUMN "phone_verified_at" DROP NOT NULL,
  DROP CONSTRAINT "users_email_normalized_check",
  ADD CONSTRAINT "users_email_normalized_check" CHECK ("email" = lower(btrim("email")));
