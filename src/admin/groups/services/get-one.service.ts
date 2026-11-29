import { Op } from "sequelize";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { Group } from "../Group";
import { GroupJudge } from "../GroupJudge";
import { GroupCandidate } from "../GroupCandidate";
import { AdminUser } from "../../users/AdminUser";
import { User } from "../../../auth/User";
import { Application } from "../../../applicants/application/Application";
import { senatorialDistrictOf } from "../../../configurations/constants";
import { currentPhaseSummaries } from "../../helpers/admin-scores.helpers";

const getGroupService = errorUtilities.withServiceErrorHandling(async (groupId: string) => {
  const group = await Group.findByPk(groupId);
  if (!group) {
    throw errorUtilities.createError("Group not found", StatusCodes.NOT_FOUND);
  }

  const [judgeRows, candidateRows] = await Promise.all([
    GroupJudge.findAll({ where: { groupId } }),
    GroupCandidate.findAll({ where: { groupId } }),
  ]);

  const judgeIds = judgeRows.map((r) => r.get("judgeId") as string);
  const judges = judgeIds.length
    ? await AdminUser.findAll({ where: { id: { [Op.in]: judgeIds } } })
    : [];
  const judgeData = judges.map((j) => ({
    id: j.get("id"),
    name: `${j.get("firstName")} ${j.get("lastName")}`,
    email: j.get("email"),
    active: j.get("active"),
  }));

  const applicationIds = candidateRows.map((r) => r.get("applicationId") as string);
  const applications = applicationIds.length
    ? await Application.findAll({ where: { id: { [Op.in]: applicationIds } } })
    : [];
  const applicantIds = applications.map((a) => a.get("applicantId") as string);
  const users = applicantIds.length
    ? await User.findAll({ where: { id: { [Op.in]: applicantIds } } })
    : [];
  const userByApplicantId = new Map(users.map((u) => [u.get("id") as string, u]));
  // Route is groups.manage-gated (Admin/Super Admin) — the same roster as
  // scores.view, so it's safe to include each contestant's current score.
  const scores = await currentPhaseSummaries(applications);

  const candidateData = applications
    .map((application) => {
      const user = userByApplicantId.get(application.get("applicantId") as string);
      if (!user) return null;
      const lga = application.get("localGovernment") as string | null;
      return {
        applicationId: application.get("id"),
        applicantId: user.get("id"),
        name: `${user.get("firstName")} ${user.get("lastName")}`,
        phase: application.get("phase"),
        score: scores.get(application.get("id") as string) ?? null,
        photo: user.get("avatarUrl"),
        lga,
        senatorialDistrict: senatorialDistrictOf(lga),
        candidateStatus: application.get("candidateStatus"),
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  return responseUtilities.handleServicesResponse(StatusCodes.OK, "Group fetched", {
    id: group.get("id"),
    name: group.get("name"),
    createdAt: group.get("createdAt"),
    judges: judgeData,
    candidates: candidateData,
  });
});

export default getGroupService;
