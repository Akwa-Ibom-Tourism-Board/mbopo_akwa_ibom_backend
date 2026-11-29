import { Op } from "sequelize";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { Group } from "../Group";
import { GroupCandidate } from "../GroupCandidate";
import { Application, ApplicationStatus } from "../../../applicants/application/Application";
import { recordActivity } from "../../helpers/activity.helpers";

// Bulk add — a group is typically built up a handful (or a whole LGA's
// worth) of contestants at a time, not one at a time. Silently skips any
// id that isn't a real submitted contestant or is already in the group,
// rather than failing the whole batch over one bad id.
const addGroupCandidatesService = errorUtilities.withServiceErrorHandling(
  async (actorId: string, groupId: string, applicationIds: string[]) => {
    const group = await Group.findByPk(groupId);
    if (!group) {
      throw errorUtilities.createError("Group not found", StatusCodes.NOT_FOUND);
    }

    const validApplications = await Application.findAll({
      where: { id: { [Op.in]: applicationIds }, status: ApplicationStatus.Submitted },
      attributes: ["id"],
    });
    const validIds = validApplications.map((a) => a.get("id") as string);

    const existing = await GroupCandidate.findAll({
      where: { groupId, applicationId: { [Op.in]: validIds } },
      attributes: ["applicationId"],
    });
    const existingIds = new Set(existing.map((r) => r.get("applicationId") as string));
    const toAdd = validIds.filter((id) => !existingIds.has(id));

    if (toAdd.length) {
      await GroupCandidate.bulkCreate(
        toAdd.map((applicationId) => ({ groupId, applicationId }) as any),
      );
      await recordActivity(
        actorId,
        "groups",
        `Added ${toAdd.length} contestant(s) to group "${group.get("name")}"`,
      );
    }

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Contestants added to group", {
      added: toAdd.length,
    });
  },
);

export default addGroupCandidatesService;
