ALTER TABLE "users"
  ADD CONSTRAINT "users_phone_e164_check" CHECK ("phone" ~ '^\+[1-9][0-9]{7,14}$'),
  ADD CONSTRAINT "users_email_normalized_check" CHECK ("email" IS NULL OR "email" = lower(btrim("email"))),
  ADD CONSTRAINT "users_country_code_check" CHECK ("country_code" ~ '^[A-Z]{2}$');

ALTER TABLE "sessions"
  ADD CONSTRAINT "sessions_expiry_check" CHECK ("expires_at" > "created_at");

ALTER TABLE "otp_challenges"
  ADD CONSTRAINT "otp_challenges_phone_e164_check" CHECK ("phone" ~ '^\+[1-9][0-9]{7,14}$'),
  ADD CONSTRAINT "otp_challenges_attempts_check" CHECK ("attempts" >= 0),
  ADD CONSTRAINT "otp_challenges_expiry_check" CHECK ("expires_at" > "created_at");
