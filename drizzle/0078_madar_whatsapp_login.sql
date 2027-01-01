-- A null MAC denotes an existing SMS verification. No number or OTP is stored.
ALTER TABLE phone_login_challenges
  ADD COLUMN IF NOT EXISTS whatsapp_mac char(64)
  CHECK (whatsapp_mac IS NULL OR whatsapp_mac ~ '^[0-9a-f]{64}$');
