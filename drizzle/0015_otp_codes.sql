-- ════════════════════════════════════════════════════════════════════════════
-- otp_codes
--
-- server/auth/otp.ts is wired — auth/router.ts imports requestOtp and verifyOtp —
-- and is written to a standard the test suite enforces by name in v65.test.ts:
--
--     expect(otpSource).toContain("createHmac");
--     expect(otpSource).not.toContain('createHash("sha256")');
--     expect(otpSource).not.toContain("[OTP-DEV]");        // never log the code
--     expect(otpSource).not.toContain("hrb-default-secret"); // no default secret
--
-- It uses HMAC-SHA-256 keyed on JWT_SECRET (rejecting a secret under 32
-- characters), crypto.randomInt rather than Math.random, five-minute expiry, a
-- five-attempt ceiling, one send per minute per address, and ten requests per IP
-- per five minutes. What it did not have was a table to write to: no otp% or
-- verif% table exists in the deployed database.
--
-- This is the mechanism the platform's non-contact custody proof depends on — a
-- one-time code sent to the owner's handset standing as evidence that custody of
-- the cargo, and the cover attaching to it, were accepted at a moment in time. It
-- completes the evidence chain:
--
--     OTP proves acceptance
--       -> trip_tracking proves position
--       -> incidents records what happened
--       -> insurance_claims is raised against a proven policy
--
-- Only the HMAC of the code is stored. A code that could be read back out of the
-- database would prove nothing, since anyone with database access could then
-- present it as the recipient's.
-- ════════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS "otp_codes" (
  "id"           integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

  -- Recipient. Not unique: a superseded code stays on the record as audit
  -- evidence rather than being overwritten by the next request.
  "email"        varchar(320) NOT NULL,

  -- HMAC-SHA-256 of the code, keyed on JWT_SECRET. Never the code itself.
  "code_hash"    varchar(64)  NOT NULL,

  -- What the code authorises: login, custody acceptance, and so on. A code
  -- issued for one purpose must not be redeemable for another.
  "purpose"      varchar(64)  NOT NULL,

  "expires_at"   timestamp    NOT NULL,
  "used"         boolean      DEFAULT false NOT NULL,
  "used_at"      timestamp,

  "attempts"     integer      DEFAULT 0 NOT NULL,
  "max_attempts" integer      DEFAULT 5 NOT NULL,

  -- Retained for the IP rate limiter and for the audit trail of who asked.
  "ip_address"   varchar(64),

  -- Present so a code issued in one organisation's context cannot be redeemed in
  -- another's. Nullable because a login code is requested before any tenant is
  -- known — the address is all that exists at that point.
  "tenant_id"    varchar(64),

  "created_at"   timestamp    DEFAULT now() NOT NULL,

  -- Attempts may not exceed the ceiling recorded on the row itself, so raising
  -- MAX_ATTEMPTS in code cannot retroactively revive an exhausted code.
  CONSTRAINT "otp_codes_attempts_within_ceiling"
    CHECK ("attempts" <= "max_attempts"),

  -- A code marked used must say when.
  CONSTRAINT "otp_codes_used_at_present"
    CHECK ("used" = false OR "used_at" IS NOT NULL)
);

-- verifyOtp looks up the newest unused, unexpired code for an address and
-- purpose; this index serves that lookup directly.
CREATE INDEX IF NOT EXISTS "otp_codes_lookup_idx"
  ON "otp_codes" ("email", "purpose", "expires_at" DESC)
  WHERE "used" = false;

-- requestOtp enforces one send per minute per address by reading the most recent
-- row for that address.
CREATE INDEX IF NOT EXISTS "otp_codes_email_created_idx"
  ON "otp_codes" ("email", "created_at" DESC);
