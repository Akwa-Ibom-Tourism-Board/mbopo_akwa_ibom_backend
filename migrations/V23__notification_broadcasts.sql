-- Additive and idempotent. `database.sync()` only alters tables in
-- development, so run this by hand against production before deploying.
--
-- History of in-app notifications sent by staff (Admin / Super Admin) to
-- applicants. The per-user rows themselves live in "Notification"; this
-- table only records who sent what, to which audience, and how many people
-- it reached.

CREATE TABLE IF NOT EXISTS "NotificationBroadcast" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "title" VARCHAR(150) NOT NULL,
  "body" TEXT NOT NULL,
  "audience" JSONB NOT NULL,
  "audienceLabel" VARCHAR(255) NOT NULL,
  "recipientCount" INTEGER NOT NULL DEFAULT 0,
  "sendEmail" BOOLEAN NOT NULL DEFAULT false,
  "createdBy" UUID REFERENCES "AdminUser"("id"),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS "NotificationBroadcast_createdAt_idx"
  ON "NotificationBroadcast" ("createdAt");
