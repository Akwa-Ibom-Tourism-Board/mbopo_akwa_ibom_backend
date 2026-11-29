import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { Group } from "../Group";
import { GroupJudge } from "../GroupJudge";
import { AdminUser, AdminRole } from "../../users/AdminUser";
import { recordActivity } from "../../helpers/activity.helpers";

// More than one judge can be in the same group — this just adds one more,
// it never replaces whoever's already there.
const addGroupJudgeService = errorUtilities.withServiceErrorHandling(
  async (actorId: string, groupId: string, judgeId: string) => {
    const group = await Group.findByPk(groupId);
    if (!group) {
      throw errorUtilities.createError("Group not found", StatusCodes.NOT_FOUND);
    }

    const judge = await AdminUser.findByPk(judgeId);
    if (!judge || (judge.get("role") as AdminRole) !== AdminRole.Judge) {
      throw errorUtilities.createError("That account isn't a Judge", StatusCodes.BAD_REQUEST);
    }

    const [, created] = await GroupJudge.findOrCreate({
      where: { groupId, judgeId },
      defaults: { groupId, judgeId } as any,
    });

    if (created) {
      await recordActivity(
        actorId,
        "groups",
        `Added ${judge.get("firstName")} ${judge.get("lastName")} to group "${group.get("name")}"`,
      );
    }

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Judge added to group");
  },
);

export default addGroupJudgeService;
