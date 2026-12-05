import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { User } from "../../../auth/User";
import { Application, ApplicationStatus } from "../../../applicants/application/Application";
import { AdminRole } from "../../users/AdminUser";
import { serializeCandidateForViewer, groupIdentityOf } from "../../helpers/candidate.helpers";
import { applicationIdsForJudge } from "../../helpers/judge-groups.helpers";

const getContestantService = errorUtilities.withServiceErrorHandling(
  async (viewerRole: AdminRole, viewerId: string, applicationId: string) => {
    const application = await Application.findByPk(applicationId);
    if (!application || application.get("status") !== ApplicationStatus.Submitted) {
      throw errorUtilities.createError("Contestant not found", StatusCodes.NOT_FOUND);
    }

    // Every judge may open any submitted candidate (Auditions is open to
    // all); inMyGroup tells the client what they may score.
    const inMyGroup =
      viewerRole === AdminRole.Judge
        ? (await applicationIdsForJudge(viewerId)).includes(applicationId)
        : undefined;

    const user = await User.findByPk(application.get("applicantId") as string);
    if (!user) {
      throw errorUtilities.createError("Contestant not found", StatusCodes.NOT_FOUND);
    }

    return responseUtilities.handleServicesResponse(
      StatusCodes.OK,
      "Contestant fetched",
      {
        ...serializeCandidateForViewer(user, application, viewerRole),
        ...(inMyGroup === undefined ? {} : { inMyGroup }),
        ...(inMyGroup ? groupIdentityOf(user) : {}),
      },
    );
  },
);

export default getContestantService;
