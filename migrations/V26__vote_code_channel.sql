-- Additive and idempotent. Run by hand against production before deploying.
--
-- Which channel voting codes are sent by, chosen by admins: 'email', 'sms'
-- or 'both'.
ALTER TABLE "VotingSetting"
  ADD COLUMN IF NOT EXISTS "codeChannel" VARCHAR(10) NOT NULL DEFAULT 'both';
