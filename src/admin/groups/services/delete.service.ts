import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { Group } from "../Group";
import { GroupJudge } from "../GroupJudge";
import { GroupCandidate } from "../GroupCandidate";
import { recordActivity } from "../../helpers/activity.helpers";

// No DB-level CASCADE is declared on the FKs (see migrations/V22), so the
// join rows are removed by hand here before the group itself.
const deleteGroupService = errorUtilities.withServiceErrorHandling(
  async (actorId: string, groupId: string) => {
    const group = await Group.findByPk(groupId);
    if (!group) {
      throw errorUtilities.createError("Group not found", StatusCodes.NOT_FOUND);
    }
    const name = group.get("name") as string;

    await GroupJudge.destroy({ where: { groupId } });
    await GroupCandidate.destroy({ where: { groupId } });
    await group.destroy();

    await recordActivity(actorId, "groups", `Deleted group "${name}"`);

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Group deleted");
  },
);

export default deleteGroupService;
