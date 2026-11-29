import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { Group } from "../Group";
import { GroupJudge } from "../GroupJudge";
import { AdminUser } from "../../users/AdminUser";
import { recordActivity } from "../../helpers/activity.helpers";

const removeGroupJudgeService = errorUtilities.withServiceErrorHandling(
  async (actorId: string, groupId: string, judgeId: string) => {
    const group = await Group.findByPk(groupId);
    if (!group) {
      throw errorUtilities.createError("Group not found", StatusCodes.NOT_FOUND);
    }

    const removed = await GroupJudge.destroy({ where: { groupId, judgeId } });
    if (removed) {
      const judge = await AdminUser.findByPk(judgeId);
      await recordActivity(
        actorId,
        "groups",
        `Removed ${judge ? `${judge.get("firstName")} ${judge.get("lastName")}` : "a judge"} from group "${group.get("name")}"`,
      );
    }

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Judge removed from group");
  },
);

export default removeGroupJudgeService;
