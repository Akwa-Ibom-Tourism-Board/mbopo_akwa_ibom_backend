import { Op } from "sequelize";
import { GroupJudge } from "../groups/GroupJudge";
import { GroupCandidate } from "../groups/GroupCandidate";

/**
 * Every Application id this judge may see/score — the union of every
 * group they belong to. An empty array means "no groups, sees nothing",
 * not "unrestricted" — callers must not treat it as "skip the filter".
 * Phase-agnostic: group membership doesn't change as a candidate moves
 * between stages, it's just who the judge is responsible for throughout.
 */
export async function applicationIdsForJudge(judgeId: string): Promise<string[]> {
  const memberships = await GroupJudge.findAll({
    where: { judgeId },
    attributes: ["groupId"],
  });
  const groupIds = memberships.map((m) => m.get("groupId") as string);
  if (!groupIds.length) return [];

  const rows = await GroupCandidate.findAll({
    where: { groupId: { [Op.in]: groupIds } },
    attributes: ["applicationId"],
  });
  return [...new Set(rows.map((r) => r.get("applicationId") as string))];
}
