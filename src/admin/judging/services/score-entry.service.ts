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
import saveScoreService, { type SaveScoreInput } from "./save-score.service";

// Admin / Super Admin typing in the Auditions score sheets judges sent them.
// The score is stored as the judge's own — same row, same rules (open stage,
// video pitch only for the candidate's group judges) — and the Event Tracker
// records who actually entered it.

/** Active judges (flagged if in this candidate's group) and their Auditions scores. */
export const getScoreEntryService = errorUtilities.withServiceErrorHandling(
  async (applicationId: string) => {
    const [judges, memberships, scores] = await Promise.all([
      AdminUser.findAll({
        where: { role: AdminRole.Judge, active: true },
        order: [["firstName", "ASC"]],
      }),
      GroupCandidate.findAll({ where: { applicationId } }),
      JudgeScore.findAll({
        where: { applicationId, roundId: { [Op.in]: roundsOf("auditions").map((r) => r.id) } },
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
      judges: judges.map((j) => ({
        id: j.get("id") as string,
        name: `${j.get("firstName")} ${j.get("lastName")}`,
        inGroup: inGroup.has(j.get("id") as string),
      })),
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
