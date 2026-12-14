import { Op } from "sequelize";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { User } from "../../../auth/User";
import { Application } from "../../../applicants/application/Application";
import { AdminUser, AdminRole } from "../../users/AdminUser";
import { GroupCandidate } from "../../groups/GroupCandidate";
import { GroupJudge } from "../../groups/GroupJudge";
import { recordActivity } from "../../helpers/activity.helpers";
import { JudgeScore, JudgeScoreStatus } from "../JudgeScore";
import { roundsOf } from "../stages.config";
import { requireOpenPhase } from "../../helpers/phase-state.helpers";
import saveScoreService, { type SaveScoreInput } from "./save-score.service";

// Admin / Super Admin typing in the Auditions score sheets judges sent them.
// The score is stored as the judge's own — same row, same rules (open stage,
// video pitch only for the candidate's group judges) — and the Event Tracker
// records who actually entered it.

/** Active judges (flagged if in this candidate's group) and their Auditions scores. */
export const getScoreEntryService = errorUtilities.withServiceErrorHandling(
  async (applicationId: string) => {
    const auditionRoundIds = roundsOf("auditions").map((r) => r.id);
    const [judges, memberships, scores, allSheets] = await Promise.all([
      AdminUser.findAll({
        where: { role: AdminRole.Judge, active: true },
        order: [["firstName", "ASC"]],
      }),
      GroupCandidate.findAll({ where: { applicationId } }),
      JudgeScore.findAll({
        where: { applicationId, roundId: { [Op.in]: auditionRoundIds } },
      }),
      // Every Auditions score sheet, so the page can say how much a judge has.
      JudgeScore.findAll({
        attributes: ["judgeId", "applicationId"],
        where: { roundId: { [Op.in]: auditionRoundIds } },
      }),
    ]);
    const groupIds = memberships.map((m) => m.get("groupId") as string);
    const inGroup = new Set(
      groupIds.length
        ? (await GroupJudge.findAll({ where: { groupId: { [Op.in]: groupIds } } })).map(
            (g) => g.get("judgeId") as string,
          )
        : [],
    );

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Score entry data fetched", {
      judges: judges.map((j) => {
        const sheets = allSheets.filter((x) => x.get("judgeId") === j.get("id"));
        return {
          id: j.get("id") as string,
          name: `${j.get("firstName")} ${j.get("lastName")}`,
          inGroup: inGroup.has(j.get("id") as string),
          sheets: sheets.length,
          candidates: new Set(sheets.map((x) => x.get("applicationId"))).size,
        };
      }),
      scores,
    });
  },
);

export const enterScoreService = errorUtilities.withServiceErrorHandling(
  async (
    staffId: string,
    judgeId: string,
    input: SaveScoreInput,
  ): Promise<ReturnType<typeof responseUtilities.handleServicesResponse>> => {
    const judge = await AdminUser.findByPk(judgeId);
    if (!judge || judge.get("role") !== AdminRole.Judge || !judge.get("active")) {
      throw errorUtilities.createError("Choose an active judge", StatusCodes.BAD_REQUEST);
    }
    const round = roundsOf("auditions").find((r) => r.id === input.roundId);
    if (!round) {
      throw errorUtilities.createError(
        "Scores can only be entered for Auditions",
        StatusCodes.BAD_REQUEST,
      );
    }
    const keys = Object.keys(input.values);
    if (
      keys.some((k) => !round.criteria.includes(k)) ||
      (input.status === JudgeScoreStatus.Submitted && keys.length !== round.criteria.length)
    ) {
      throw errorUtilities.createError("Score every criterion for this round", StatusCodes.BAD_REQUEST);
    }

    const saved = await saveScoreService(judgeId, input);

    const application = await Application.findByPk(input.applicationId);
    const user = application && (await User.findByPk(application.get("applicantId") as string));
    const candidate = user
      ? `${user.get("firstName") ?? ""} ${user.get("lastName") ?? ""}`.trim()
      : "a candidate";
    await recordActivity(
      staffId,
      "judging",
      `${input.status === JudgeScoreStatus.Submitted ? "Entered" : "Saved a draft of"} the ${round.name} score for ${candidate} on behalf of ${judge.get("firstName")} ${judge.get("lastName")}`,
      [input.applicationId],
    );

    return saved!;
  },
);

/**
 * Removes a judge's Auditions scores — for one candidate, or (with no
 * applicationId) for every candidate. Totals are computed from these rows, so
 * they drop as soon as the rows are gone. Same lock as entering a score.
 * The deleted marks are written to the Event Tracker so they can be re-entered.
 */
export const deleteJudgeScoresService = errorUtilities.withServiceErrorHandling(
  async (staffId: string, judgeId: string, applicationId?: string) => {
    await requireOpenPhase("auditions");
    const judge = await AdminUser.findByPk(judgeId);
    if (!judge || judge.get("role") !== AdminRole.Judge) {
      throw errorUtilities.createError("Judge not found", StatusCodes.NOT_FOUND);
    }
    const rounds = roundsOf("auditions");
    const rows = await JudgeScore.findAll({
      where: {
        judgeId,
        roundId: { [Op.in]: rounds.map((r) => r.id) },
        ...(applicationId ? { applicationId } : {}),
      },
    });
    if (!rows.length) {
      throw errorUtilities.createError("There are no scores to delete", StatusCodes.NOT_FOUND);
    }

    await JudgeScore.destroy({
      where: { id: { [Op.in]: rows.map((r) => r.get("id") as string) } },
    });

    const byCandidate = new Map<string, JudgeScore[]>();
    for (const row of rows) {
      const id = row.get("applicationId") as string;
      byCandidate.set(id, [...(byCandidate.get(id) ?? []), row]);
    }
    const judgeName = `${judge.get("firstName")} ${judge.get("lastName")}`;
    for (const [id, scores] of byCandidate) {
      const application = await Application.findByPk(id);
      const user = application && (await User.findByPk(application.get("applicantId") as string));
      const candidate = user
        ? `${user.get("firstName") ?? ""} ${user.get("lastName") ?? ""}`.trim()
        : "a candidate";
      const marks = rounds
        .flatMap((round) => {
          const score = scores.find((x) => x.get("roundId") === round.id);
          if (!score) return [];
          const values = score.get("values") as Record<string, number>;
          const list = Object.entries(values)
            .map(([criterion, value]) => `${criterion} ${value}`)
            .join(", ");
          const draft = score.get("status") === JudgeScoreStatus.Draft ? " (draft)" : "";
          return [`${round.name}${draft}: ${list}`];
        })
        .join("; ");
      await recordActivity(
        staffId,
        "judging",
        `Deleted ${judgeName}'s Auditions scores for ${candidate}. Removed marks — ${marks}`,
        [id],
      );
    }

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Scores deleted", {
      sheets: rows.length,
      candidates: byCandidate.size,
    });
  },
);
