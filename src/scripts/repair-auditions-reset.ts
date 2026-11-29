/**
 * One-off repair for a bug in stages/services/reset-phase.service.ts: resetting
 * Auditions (the one phase with no "previous phase" to fall back to) wiped
 * every affected candidate's `phase`/`candidateStatus` to null instead of
 * back to "auditions"/"active" — dropping them out of judging entirely,
 * with no code path left to restore them (unlike every later phase, nothing
 * re-populates Auditions on open; candidates land there once, at
 * submission — see applicants/application/services/submit.service.ts).
 *
 * This finds every *submitted* application sitting in that broken state
 * (phase and candidateStatus both null — submission always sets both, so
 * that combination on a submitted application only happens via this bug)
 * and puts it back to phase "auditions", candidateStatus "active": exactly
 * where it would be right after a *correct* reset of the first stage.
 *
 * Dry run by default — prints what it would do. Pass --apply to actually
 * write the fix. Run with: npx ts-node src/scripts/repair-auditions-reset.ts [--apply]
 */
import { database } from "../configurations/database";
import {
  Application,
  ApplicationStatus,
  CandidateStage,
  CandidateJudgingStatus,
} from "../applicants/application/Application";
import { User } from "../auth/User";

async function main() {
  const apply = process.argv.includes("--apply");

  const broken = await Application.findAll({
    where: { status: ApplicationStatus.Submitted, phase: null, candidateStatus: null },
  });

  if (!broken.length) {
    console.log("No broken applications found — nothing to do.");
    return;
  }

  const applicantIds = broken.map((a) => a.get("applicantId") as string);
  const users = await User.findAll({ where: { id: applicantIds } });
  const nameById = new Map(
    users.map((u) => [u.get("id") as string, `${u.get("firstName")} ${u.get("lastName")}`]),
  );

  console.log(`Found ${broken.length} submitted application(s) with no phase/status:`);
  for (const a of broken) {
    console.log(`  - ${nameById.get(a.get("applicantId") as string) ?? a.get("applicantId")}`);
  }

  if (!apply) {
    console.log("\nDry run only — rerun with --apply to restore them to Auditions / Active.");
    return;
  }

  await Application.update(
    {
      phase: "auditions",
      stage: CandidateStage.Auditions,
      candidateStatus: CandidateJudgingStatus.Active,
    } as any,
    { where: { status: ApplicationStatus.Submitted, phase: null, candidateStatus: null } },
  );
  console.log(`\nRestored ${broken.length} application(s) to Auditions / Active.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => database.close());
