-- Additive and idempotent. Run by hand against production before deploying.
--
-- The local government a contestant represents in the competition. It starts
-- as their own local government and only differs once an Admin changes it
-- (e.g. when compiling the Grand Finale line-up).

ALTER TABLE "Application" ADD COLUMN IF NOT EXISTS "representingLga" VARCHAR(64);

UPDATE "Application"
SET "representingLga" = "localGovernment"
WHERE "representingLga" IS NULL AND "localGovernment" IS NOT NULL;
