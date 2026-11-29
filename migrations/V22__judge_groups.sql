-- Additive and idempotent. `database.sync()` only alters tables in
-- development, so run this by hand against production before deploying.
--
-- Judge groups: an Admin/Super Admin assigns a judge (or several) to a
-- named group of contestants. Once a judge belongs to at least one group,
-- they only see and may score the contestants in their own group(s) — see
-- admin/helpers/judge-groups.helpers.ts. A judge with no group at all sees
-- no contestants, by design.

CREATE TABLE IF NOT EXISTS "Group" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "name" VARCHAR(150) NOT NULL,
  "createdBy" UUID REFERENCES "AdminUser"("id"),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS "GroupJudge" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "groupId" UUID NOT NULL REFERENCES "Group"("id"),
  "judgeId" UUID NOT NULL REFERENCES "AdminUser"("id"),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'GroupJudge_group_judge_key'
  ) THEN
    ALTER TABLE "GroupJudge" ADD CONSTRAINT "GroupJudge_group_judge_key"
      UNIQUE ("groupId", "judgeId");
  END IF;
END$$;

CREATE TABLE IF NOT EXISTS "GroupCandidate" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "groupId" UUID NOT NULL REFERENCES "Group"("id"),
  "applicationId" UUID NOT NULL REFERENCES "Application"("id"),
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes WHERE indexname = 'GroupCandidate_group_application_key'
  ) THEN
    ALTER TABLE "GroupCandidate" ADD CONSTRAINT "GroupCandidate_group_application_key"
      UNIQUE ("groupId", "applicationId");
  END IF;
END$$;
