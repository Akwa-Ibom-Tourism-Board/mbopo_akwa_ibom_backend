import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { Group } from "../Group";
import { recordActivity } from "../../helpers/activity.helpers";

const createGroupService = errorUtilities.withServiceErrorHandling(
  async (actorId: string, name: string) => {
    const group = await Group.create({ name, createdBy: actorId } as any);
    await recordActivity(actorId, "groups", `Created group "${name}"`);

    return responseUtilities.handleServicesResponse(StatusCodes.CREATED, "Group created", {
      id: group.get("id"),
      name: group.get("name"),
      createdAt: group.get("createdAt"),
      judgeCount: 0,
      judgeNames: [],
      candidateCount: 0,
    });
  },
);

export default createGroupService;
