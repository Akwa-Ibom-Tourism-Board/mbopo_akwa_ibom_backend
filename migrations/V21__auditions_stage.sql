-- `database.sync()` only alters tables in development, so run this by hand
-- against production before deploying. Unlike every other migration so
-- far, this one is NOT purely additive: it removes two enum values and
-- migrates existing rows off them first, so read it carefully before
-- running it against a database with real data.
--
-- Two policy changes land together here:
--  1. "Local Government Selection" and "Senatorial District Selection"
--     (Application.stage / phase, and PhaseState rows keyed by them) merge
--     into one "Auditions" stage. Existing rows in either old stage become
--     "auditions" — nothing is deleted, only relabelled, except that if
--     both an 'lga' and a 'senatorial' PhaseState row already exist, the
--     'lga' row's progress (the chronologically earlier stage) is kept as
--     the surviving 'auditions' row and the 'senatorial' row is dropped,
--     since only one row can own that id.
--  2. The Head Judge role is retired. Any existing Head Judge account
--     becomes a plain Judge (judges keep scoring and submitting results;
--     only opening/closing a stage is now Admin/Super Admin only).

-- ── 1. Application.stage: lga_selection + senatorial_selection -> auditions
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'enum_Application_stage' AND e.enumlabel = 'senatorial_selection'
  ) THEN
    UPDATE "Application" SET stage = 'lga_selection' WHERE stage = 'senatorial_selection';

    ALTER TYPE "enum_Application_stage" RENAME TO "enum_Application_stage_old";
    CREATE TYPE "enum_Application_stage" AS ENUM ('auditions', 'grand_finale');
    ALTER TABLE "Application"
      ALTER COLUMN "stage" TYPE "enum_Application_stage" USING (
        CASE "stage"::text
          WHEN 'lga_selection' THEN 'auditions'
          WHEN 'grand_finale' THEN 'grand_finale'
        END
      )::"enum_Application_stage";
    DROP TYPE "enum_Application_stage_old";
  END IF;
END$$;

-- ── 2. Application.phase: plain string column, same rename
UPDATE "Application" SET phase = 'auditions' WHERE phase IN ('lga', 'senatorial');

-- ── 3. PhaseState: consolidate 'lga'/'senatorial' rows into one 'auditions'
-- row. phaseId is the primary key, so only one can survive; prefer 'lga'
-- (the earlier stage) when both exist.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "PhaseState" WHERE "phaseId" = 'lga') THEN
    IF EXISTS (SELECT 1 FROM "PhaseState" WHERE "phaseId" = 'auditions') THEN
      DELETE FROM "PhaseState" WHERE "phaseId" IN ('lga', 'senatorial');
    ELSE
      UPDATE "PhaseState" SET "phaseId" = 'auditions' WHERE "phaseId" = 'lga';
      DELETE FROM "PhaseState" WHERE "phaseId" = 'senatorial';
    END IF;
  ELSIF EXISTS (SELECT 1 FROM "PhaseState" WHERE "phaseId" = 'senatorial') THEN
    IF EXISTS (SELECT 1 FROM "PhaseState" WHERE "phaseId" = 'auditions') THEN
      DELETE FROM "PhaseState" WHERE "phaseId" = 'senatorial';
    ELSE
      UPDATE "PhaseState" SET "phaseId" = 'auditions' WHERE "phaseId" = 'senatorial';
    END IF;
  END IF;
END$$;

-- Note: JudgeScore.roundId values (s1-intro, s1-written, s2-walk,
-- s2-quick, s3-r1..r5) are unchanged by the merge — every existing score
-- row stays valid as-is, no migration needed there.

-- ── 4. AdminUser.role: retire head_judge, converting any existing account
-- to a plain Judge.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_enum e JOIN pg_type t ON e.enumtypid = t.oid
    WHERE t.typname = 'enum_AdminUser_role' AND e.enumlabel = 'head_judge'
  ) THEN
    UPDATE "AdminUser" SET role = 'judge' WHERE role = 'head_judge';

    ALTER TYPE "enum_AdminUser_role" RENAME TO "enum_AdminUser_role_old";
    CREATE TYPE "enum_AdminUser_role" AS ENUM ('super_admin', 'admin', 'media', 'judge', 'customer_service');
    ALTER TABLE "AdminUser"
      ALTER COLUMN "role" TYPE "enum_AdminUser_role" USING ("role"::text::"enum_AdminUser_role");
    DROP TYPE "enum_AdminUser_role_old";
  END IF;
END$$;
