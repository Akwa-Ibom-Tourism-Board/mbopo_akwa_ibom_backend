-- Additive and idempotent. Run by hand against production before deploying.
--
-- One-vote-per-person public voting: who has voted (hashed, never the raw
-- email or device id), the pending email codes, and the voting window.

CREATE TABLE IF NOT EXISTS "Vote" (
  "id" UUID PRIMARY KEY,
  "applicationId" UUID NOT NULL REFERENCES "Application"("id") ON DELETE CASCADE,
  "emailHash" VARCHAR(64) NOT NULL,
  "deviceHash" VARCHAR(64) NOT NULL,
  "ipHash" VARCHAR(64),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS "Vote_emailHash_key" ON "Vote" ("emailHash");
CREATE UNIQUE INDEX IF NOT EXISTS "Vote_deviceHash_key" ON "Vote" ("deviceHash");
CREATE INDEX IF NOT EXISTS "Vote_applicationId_idx" ON "Vote" ("applicationId");

CREATE TABLE IF NOT EXISTS "VoteCode" (
  "emailHash" VARCHAR(64) PRIMARY KEY,
  "applicationId" UUID NOT NULL,
  "codeHash" VARCHAR(100) NOT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "sends" INTEGER NOT NULL DEFAULT 1,
  "windowStartedAt" TIMESTAMPTZ NOT NULL,
  "lastSentAt" TIMESTAMPTZ NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Singleton row (id is always 1). No dates = voting not scheduled yet.
CREATE TABLE IF NOT EXISTS "VotingSetting" (
  "id" INTEGER PRIMARY KEY,
  "opensAt" TIMESTAMPTZ,
  "closesAt" TIMESTAMPTZ,
  "updatedBy" UUID REFERENCES "AdminUser"("id"),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO "VotingSetting" ("id") VALUES (1) ON CONFLICT ("id") DO NOTHING;

-- Clear the counts left by the old simulated payments. The NOT EXISTS guard
-- means re-running this file can never wipe real votes.
UPDATE "Application" SET "voteCount" = 0
WHERE "voteCount" <> 0 AND NOT EXISTS (SELECT 1 FROM "Vote");
