import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { Group } from "../Group";
import { recordActivity } from "../../helpers/activity.helpers";

const updateGroupService = errorUtilities.withServiceErrorHandling(
  async (actorId: string, groupId: string, name: string) => {
    const group = await Group.findByPk(groupId);
    if (!group) {
      throw errorUtilities.createError("Group not found", StatusCodes.NOT_FOUND);
    }

    await group.update({ name } as any);
    await recordActivity(actorId, "groups", `Renamed group to "${name}"`);

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Group updated", {
      id: group.get("id"),
      name: group.get("name"),
    });
  },
);

export default updateGroupService;
