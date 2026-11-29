import { Op } from "sequelize";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { Group } from "../Group";
import { GroupCandidate } from "../GroupCandidate";
import { Application, ApplicationStatus } from "../../../applicants/application/Application";
import { User } from "../../../auth/User";
import { recordActivity } from "../../helpers/activity.helpers";
import { groupMembershipFor } from "../../helpers/judge-groups.helpers";

// Bulk add — a group is typically built up a handful (or a whole LGA's
// worth) of contestants at a time, not one at a time. Silently skips any
// id that isn't a real submitted contestant or is already in this group,
// rather than failing the whole batch over one bad id. A contestant
// already in a *different* group is reported back instead of skipped
// quietly — a group is a one-time judging-panel assignment (see Group.ts),
// so this is a real conflict, not a no-op like re-adding an existing member.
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

    const membership = await groupMembershipFor(validIds);
    const alreadyHere = new Set(
      [...membership.entries()].filter(([, m]) => m.groupId === groupId).map(([id]) => id),
    );
    const elsewhereIds = [...membership.entries()]
      .filter(([id, m]) => m.groupId !== groupId && !alreadyHere.has(id))
      .map(([id]) => id);
    const toAdd = validIds.filter((id) => !membership.has(id));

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

    let blocked: { id: string; name: string; groupName: string }[] = [];
    if (elsewhereIds.length) {
      const blockedApplications = await Application.findAll({
        where: { id: { [Op.in]: elsewhereIds } },
      });
      const applicantIds = blockedApplications.map((a) => a.get("applicantId") as string);
      const users = await User.findAll({ where: { id: { [Op.in]: applicantIds } } });
      const userByApplicantId = new Map(users.map((u) => [u.get("id") as string, u]));
      blocked = blockedApplications.map((application) => {
        const id = application.get("id") as string;
        const user = userByApplicantId.get(application.get("applicantId") as string);
        return {
          id,
          name: user ? `${user.get("firstName")} ${user.get("lastName")}` : "Unknown",
          groupName: membership.get(id)!.groupName,
        };
      });
    }

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Contestants added to group", {
      added: toAdd.length,
      blocked,
    });
  },
);

export default addGroupCandidatesService;
