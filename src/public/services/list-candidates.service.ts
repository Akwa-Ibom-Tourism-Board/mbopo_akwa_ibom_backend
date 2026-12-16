import { Op } from "sequelize";
import errorUtilities from "../../configurations/error-handler";
import responseUtilities from "../../configurations/response";
import { StatusCodes } from "../../configurations/statusCodes";
import { User } from "../../auth/User";
import { Application, ApplicationStatus, CandidateStage } from "../../applicants/application/Application";
import { AKWA_IBOM_LGAS } from "../../configurations/constants";
import { isPubliclyVisible, serializeCandidateForPublic } from "../helpers/public-candidate.helpers";

export interface PublicCandidateListQuery {
  lga?: string;
}

// Unauthenticated. No pagination: the public candidate pool is small
// (bounded by the pageant's own per-LGA/per-stage quotas), unlike the
// admin-side Applicants/Contestants lists.
const listCandidatesService = errorUtilities.withServiceErrorHandling(
  async (query: PublicCandidateListQuery) => {
    const where: any = {
      status: ApplicationStatus.Submitted,
      // Visible once they've passed Auditions — with only two stages now,
      // that just means they're in the Grand Finale. See
      // public-candidate.helpers.ts's isPubliclyVisible for the same rule.
      stage: CandidateStage.GrandFinale,
    };
    if (query.lga?.trim() && (AKWA_IBOM_LGAS as readonly string[]).includes(query.lga.trim())) {
      const lga = query.lga.trim();
      where[Op.or] = [
        { representingLga: lga },
        { representingLga: null, localGovernment: lga },
      ];
    }

    const applications = await Application.findAll({ where, order: [["voteCount", "DESC"]] });
    const visible = applications.filter(isPubliclyVisible);

    const applicantIds = visible.map((application) => application.get("applicantId") as string);
    const users = await User.findAll({ where: { id: { [Op.in]: applicantIds } } });
    const userById = new Map(users.map((user) => [user.get("id") as string, user]));

    const candidates = visible
      .map((application) => {
        const user = userById.get(application.get("applicantId") as string);
        return user ? serializeCandidateForPublic(user, application) : null;
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Candidates fetched", {
      candidates,
    });
  },
);

export default listCandidatesService;
