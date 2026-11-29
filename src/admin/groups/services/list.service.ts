import { Op } from "sequelize";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { Group } from "../Group";
import { GroupJudge } from "../GroupJudge";
import { GroupCandidate } from "../GroupCandidate";
import { AdminUser } from "../../users/AdminUser";

// Every group with a quick headcount — the detail page (get-one) is where
// the actual judge/candidate rosters live.
const listGroupsService = errorUtilities.withServiceErrorHandling(async () => {
  const groups = await Group.findAll({ order: [["createdAt", "ASC"]] });
  const groupIds = groups.map((g) => g.get("id") as string);

  const [judgeRows, candidateRows] = await Promise.all([
    groupIds.length
      ? GroupJudge.findAll({ where: { groupId: { [Op.in]: groupIds } } })
      : Promise.resolve([]),
    groupIds.length
      ? GroupCandidate.findAll({ where: { groupId: { [Op.in]: groupIds } } })
      : Promise.resolve([]),
  ]);

  const judgeIds = [...new Set(judgeRows.map((r) => r.get("judgeId") as string))];
  const judges = judgeIds.length
    ? await AdminUser.findAll({ where: { id: { [Op.in]: judgeIds } } })
    : [];
  const judgeNameById = new Map(
    judges.map((j) => [j.get("id") as string, `${j.get("firstName")} ${j.get("lastName")}`]),
  );

  const data = groups.map((group) => {
    const id = group.get("id") as string;
    const judgeNames = judgeRows
      .filter((r) => r.get("groupId") === id)
      .map((r) => judgeNameById.get(r.get("judgeId") as string))
      .filter((n): n is string => Boolean(n));
    const candidateCount = candidateRows.filter((r) => r.get("groupId") === id).length;

    return {
      id,
      name: group.get("name"),
      createdAt: group.get("createdAt"),
      judgeCount: judgeNames.length,
      judgeNames,
      candidateCount,
    };
  });

  return responseUtilities.handleServicesResponse(StatusCodes.OK, "Groups fetched", data);
});

export default listGroupsService;
