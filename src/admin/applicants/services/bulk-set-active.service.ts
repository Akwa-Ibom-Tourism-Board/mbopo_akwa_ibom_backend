import { Op } from "sequelize";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { User } from "../../../auth/User";
import { Application } from "../../../applicants/application/Application";
import { recordActivity } from "../../helpers/activity.helpers";

// Ids that don't match a real applicant are skipped silently rather than
// failing the whole batch — same convention as groups' bulk add-candidates.
const bulkSetApplicantActiveService = errorUtilities.withServiceErrorHandling(
  async (actorId: string, userIds: string[], active: boolean) => {
    const users = await User.findAll({ where: { id: { [Op.in]: userIds } } });
    if (!users.length) {
      throw errorUtilities.createError("No matching applicants found", StatusCodes.NOT_FOUND);
    }
    const foundIds = users.map((u) => u.get("id") as string);

    await User.update(
      { active, ...(active ? {} : { refreshToken: null }) } as any,
      { where: { id: { [Op.in]: foundIds } } },
    );

    const applications = await Application.findAll({
      where: { applicantId: { [Op.in]: foundIds } },
      attributes: ["id"],
    });

    await recordActivity(
      actorId,
      "candidates",
      `${active ? "Reactivated" : "Deactivated"} ${foundIds.length} applicant account${foundIds.length === 1 ? "" : "s"}`,
      applications.map((a) => a.get("id") as string),
    );

    return responseUtilities.handleServicesResponse(
      StatusCodes.OK,
      active ? "Applicants reactivated" : "Applicants disabled",
      { updated: foundIds.length },
    );
  },
);

export default bulkSetApplicantActiveService;
