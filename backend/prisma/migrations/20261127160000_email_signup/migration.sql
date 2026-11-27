-- Inscription par e-mail : le numéro de téléphone devient facultatif, demandé au moment où il sert.
ALTER TABLE "users" ALTER COLUMN "phone" DROP NOT NULL;

-- Codes à usage unique envoyés par SMS ou par e-mail.
CREATE TYPE "OtpChannel" AS ENUM ('SMS', 'EMAIL');
ALTER TYPE "OtpPurpose" ADD VALUE 'EMAIL_VERIFICATION';

DROP INDEX "otp_challenges_phone_purpose_created_at_idx";
ALTER TABLE "otp_challenges" DROP CONSTRAINT "otp_challenges_phone_e164_check";
ALTER TABLE "otp_challenges" RENAME COLUMN "phone" TO "recipient";
ALTER TABLE "otp_challenges"
  ALTER COLUMN "recipient" TYPE VARCHAR(254),
  ADD COLUMN "channel" "OtpChannel" NOT NULL DEFAULT 'SMS';
ALTER TABLE "otp_challenges" ALTER COLUMN "channel" DROP DEFAULT;
ALTER TABLE "otp_challenges"
  ADD CONSTRAINT "otp_challenges_recipient_check" CHECK (
    ("channel" = 'SMS' AND "recipient" ~ '^\+[1-9][0-9]{7,14}$')
    OR ("channel" = 'EMAIL' AND "recipient" = lower(btrim("recipient")) AND "recipient" LIKE '%_@_%')
  );

CREATE INDEX "otp_challenges_channel_recipient_purpose_created_at_idx"
  ON "otp_challenges" ("channel", "recipient", "purpose", "created_at");
