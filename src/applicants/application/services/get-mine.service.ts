import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { Application } from "../Application";
import { groupMembershipFor } from "../../../admin/helpers/judge-groups.helpers";

const getMineService = errorUtilities.withServiceErrorHandling(
  async (applicantId: string) => {
    const application = await Application.findOne({ where: { applicantId } });

    if (!application) {
      throw errorUtilities.createError(
        "No application found",
        StatusCodes.NOT_FOUND,
      );
    }

    const membership = (
      await groupMembershipFor([application.get("id") as string])
    ).get(application.get("id") as string);

    return responseUtilities.handleServicesResponse(
      StatusCodes.OK,
      "Application fetched",
      {
        ...application.toJSON(),
        // The judging panel (group) the candidate sits in — name only,
        // never who the judges are or any scores.
        group: membership ? { name: membership.groupName } : null,
      },
    );
  },
);

export default getMineService;
