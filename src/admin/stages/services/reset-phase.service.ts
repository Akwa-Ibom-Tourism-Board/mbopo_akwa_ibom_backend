import { Op } from "sequelize";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { CandidateJudgingStatus } from "../../../applicants/application/Application";
import { getOrCreatePhaseState } from "../../helpers/phase-state.helpers";
import { getJudgingPool, applyJudgingDecision } from "../../helpers/candidate-judging.helpers";
import { JudgeScore } from "../../judging/JudgeScore";
import { roundsOf } from "../../judging/stages.config";
import { PHASES, phaseIndex, prevPhaseId, phaseTitle, stageOfPhase, type PhaseId } from "../../judging/phases.config";
import { PhaseState, PhaseStatus } from "../PhaseState";
import { recordActivity } from "../../helpers/activity.helpers";

/**
 * Wipes a stage back to "never opened" — gated at the route via
 * "stages.reset" (Super Admin only). Unlike reopenPhaseService (which
 * keeps the reopened stage's own scores and leaves it Open for judges to
 * correct), this blanks the stage's own scores too and leaves it Pending,
 * so opening it again runs exactly like the very first time: the incoming
 * pool is recomputed from scratch, openedAt/closedAt/countedJudgeIds etc.
 * are all gone.
 *
 * Every later stage that was ever opened is wiped the same way, for the
 * same reason reopen does it — their state was built on this one's results.
 */
const resetPhaseService = errorUtilities.withServiceErrorHandling(
  async (actorId: string, phaseId: PhaseId) => {
    const state = await getOrCreatePhaseState(phaseId);
    if (state.get("status") === PhaseStatus.Pending) {
      throw errorUtilities.createError(
        `${phaseTitle(phaseId)} hasn't been opened yet — nothing to reset`,
        StatusCodes.CONFLICT,
      );
    }

    const idx = phaseIndex(phaseId);
    const allStates = await PhaseState.findAll();
    const statusByPhase = new Map(allStates.map((s) => [s.get("phaseId") as PhaseId, s.get("status")]));

    const later = PHASES.filter((p) => phaseIndex(p.id) > idx).map((p) => p.id);
    const laterWiped = later.filter(
      (id) => (statusByPhase.get(id) ?? PhaseStatus.Pending) !== PhaseStatus.Pending,
    );
    const toReset = [phaseId, ...laterWiped];

    const roundIds = toReset.flatMap((id) => roundsOf(id).map((r) => r.id));
    await JudgeScore.destroy({ where: { roundId: { [Op.in]: roundIds } } });

    // Everyone at or beyond this stage goes back to where they stood right
    // before it ever opened: through the previous stage and waiting to be
    // pulled in again when it reopens. Auditions has no previous stage —
    // candidates land there once, at submission (see
    // applicants/application/services/submit.service.ts), and nothing else
    // ever re-populates it — so resetting it must put them back at
    // "freshly submitted", not take the phase away from them entirely.
    const prev = prevPhaseId(phaseId);
    const pool = await getJudgingPool();
    const affected = pool.filter((application) => {
      const phase = application.get("phase") as PhaseId | null;
      return Boolean(phase) && phaseIndex(phase as PhaseId) >= idx;
    });
    await applyJudgingDecision(affected.map((c) => c.get("id") as string), {
      phase: prev ?? phaseId,
      stage: stageOfPhase(prev ?? phaseId),
      candidateStatus: prev ? CandidateJudgingStatus.Advanced : CandidateJudgingStatus.Active,
      eliminatedAtPhase: null,
      disqualifiedAtPhase: null,
      disqualificationReason: null,
    });

    for (const id of toReset) {
      const resetState = await getOrCreatePhaseState(id);
      await resetState.update({
        status: PhaseStatus.Pending,
        openedAt: null,
        openedBy: null,
        closedAt: null,
        closedBy: null,
        countedJudgeIds: null,
        resultsSubmittedAt: null,
        resultsSubmittedBy: null,
        reopenedAt: null,
        reopenedBy: null,
        passedIds: null,
      } as any);
    }

    await recordActivity(
      actorId,
      "judging",
      laterWiped.length
        ? `Reset ${phaseTitle(phaseId)} and cleared ${laterWiped.map(phaseTitle).join(", ")}`
        : `Reset ${phaseTitle(phaseId)}`,
    );

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Stage reset", {
      reset: toReset,
    });
  },
);

export default resetPhaseService;
