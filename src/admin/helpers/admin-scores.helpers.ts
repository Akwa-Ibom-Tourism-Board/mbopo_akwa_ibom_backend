import { Op } from "sequelize";
import { Application } from "../../applicants/application/Application";
import { JudgeScore, JudgeScoreStatus } from "../judging/JudgeScore";
import { AdminUser } from "../users/AdminUser";
import { PHASES, phaseIndex, phaseTitle, type PhaseId } from "../judging/phases.config";
import { roundsOf } from "../judging/stages.config";
import { PhaseState, PhaseStatus } from "../stages/PhaseState";
import { buildStandings } from "./leaderboard.helpers";
import { countedJudges } from "./phase-state.helpers";
import { avg, roundScore, stageScoreForJudge } from "./judging-scoring.helpers";

export interface ScoreSummary {
  total: number | null;
  average: number | null;
  judgesScored: number;
}

/** Same numbers the judges' leaderboard uses, keyed by Application id. */
export async function phaseScoreSummaries(phaseId: PhaseId): Promise<Map<string, ScoreSummary>> {
  const standings = await buildStandings(phaseId);
  return new Map(
    standings.map((s) => [
      s.applicationId,
      {
        total: s.total,
        average: s.average,
        judgesScored: Object.values(s.perJudge).filter(Boolean).length,
      },
    ]),
  );
}

/** Summary at each candidate's *current* phase — one buildStandings per distinct phase. */
export async function currentPhaseSummaries(
  applications: Application[],
): Promise<Map<string, (ScoreSummary & { phaseId: PhaseId }) | null>> {
  const phases = [
    ...new Set(applications.map((a) => a.get("phase") as PhaseId | null).filter(Boolean)),
  ] as PhaseId[];
  const byPhase = new Map<PhaseId, Map<string, ScoreSummary>>();
  for (const phase of phases) byPhase.set(phase, await phaseScoreSummaries(phase));

  const out = new Map<string, (ScoreSummary & { phaseId: PhaseId }) | null>();
  for (const a of applications) {
    const phase = a.get("phase") as PhaseId | null;
    const summary = phase ? byPhase.get(phase)?.get(a.get("id") as string) : undefined;
    out.set(a.get("id") as string, summary && phase ? { ...summary, phaseId: phase } : null);
  }
  return out;
}

/** Full per-phase, per-judge, per-round breakdown for one candidate. */
export async function candidateScoreBreakdown(application: Application) {
  const applicationId = application.get("id") as string;
  const currentPhase = application.get("phase") as PhaseId | null;
  const currentIdx = currentPhase ? phaseIndex(currentPhase) : -1;
  const candidateStatus = application.get("candidateStatus") as string | null;

  const [scores, states] = await Promise.all([
    JudgeScore.findAll({
      where: { applicationId, status: JudgeScoreStatus.Submitted },
    }),
    PhaseState.findAll(),
  ]);
  const statusByPhase = new Map(states.map((s) => [s.get("phaseId") as PhaseId, s.get("status")]));

  const judgeIds = [...new Set(scores.map((s) => s.get("judgeId") as string))];
  const judges = judgeIds.length
    ? await AdminUser.findAll({ where: { id: { [Op.in]: judgeIds } } })
    : [];
  const judgeName = new Map(
    judges.map((j) => [j.get("id") as string, `${j.get("firstName")} ${j.get("lastName")}`]),
  );

  const phases = [];
  for (const def of PHASES) {
    const idx = phaseIndex(def.id);
    const rounds = roundsOf(def.id);
    const roundIds = new Set(rounds.map((r) => r.id));
    const phaseScores = scores.filter((s) => roundIds.has(s.get("roundId") as string));
    if (idx > currentIdx && phaseScores.length === 0) continue;

    const counted = new Set((await countedJudges(def.id)).map((j) => j.id));
    const byJudge = new Map<string, typeof phaseScores>();
    for (const s of phaseScores) {
      const id = s.get("judgeId") as string;
      byJudge.set(id, [...(byJudge.get(id) ?? []), s]);
    }

    const judgeRows = [...byJudge.entries()].map(([judgeId, rows]) => {
      const like = rows.map((r) => ({
        roundId: r.get("roundId") as string,
        values: r.get("values") as Record<string, number>,
        status: "submitted" as const,
      }));
      const stage = stageScoreForJudge(like, rounds);
      return {
        judgeId,
        judgeName: judgeName.get(judgeId) ?? "Former judge",
        counted: counted.has(judgeId),
        stageScore: stage?.score ?? null,
        rounds: Object.fromEntries(
          rounds.map((r) => {
            const s = like.find((x) => x.roundId === r.id);
            return [r.id, s ? { values: s.values, score: roundScore(s.values, r.criteria) } : null];
          }),
        ),
      };
    });

    const countedScores = judgeRows
      .filter((j) => j.counted && j.stageScore != null)
      .map((j) => j.stageScore as number);

    const outcome =
      idx < currentIdx
        ? "advanced"
        : idx === currentIdx
          ? candidateStatus === "active"
            ? "competing"
            : candidateStatus
          : null;

    phases.push({
      phaseId: def.id,
      title: phaseTitle(def.id),
      phaseStatus: (statusByPhase.get(def.id) as PhaseStatus | undefined) ?? PhaseStatus.Pending,
      outcome,
      rounds: rounds.map((r) => ({ id: r.id, code: r.code, name: r.name, criteria: r.criteria })),
      judges: judgeRows,
      total: countedScores.length ? countedScores.reduce((a, b) => a + b, 0) : null,
      average: avg(countedScores),
    });
  }

  return {
    applicationId,
    currentPhase,
    candidateStatus,
    eliminatedAtPhase: application.get("eliminatedAtPhase") ?? null,
    disqualifiedAtPhase: application.get("disqualifiedAtPhase") ?? null,
    disqualificationReason: application.get("disqualificationReason") ?? null,
    phases,
  };
}
