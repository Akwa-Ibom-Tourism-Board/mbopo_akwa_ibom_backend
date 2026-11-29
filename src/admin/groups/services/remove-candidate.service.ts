import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { Group } from "../Group";
import { GroupCandidate } from "../GroupCandidate";
import { recordActivity } from "../../helpers/activity.helpers";

const removeGroupCandidateService = errorUtilities.withServiceErrorHandling(
  async (actorId: string, groupId: string, applicationId: string) => {
    const group = await Group.findByPk(groupId);
    if (!group) {
      throw errorUtilities.createError("Group not found", StatusCodes.NOT_FOUND);
    }

    const removed = await GroupCandidate.destroy({ where: { groupId, applicationId } });
    if (removed) {
      await recordActivity(
        actorId,
        "groups",
        `Removed a contestant from group "${group.get("name")}"`,
        [applicationId],
      );
    }

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Contestant removed from group");
  },
);

export default removeGroupCandidateService;
