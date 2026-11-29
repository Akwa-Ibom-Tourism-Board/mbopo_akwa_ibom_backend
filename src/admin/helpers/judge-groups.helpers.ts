import { Op } from "sequelize";
import { GroupJudge } from "../groups/GroupJudge";
import { GroupCandidate } from "../groups/GroupCandidate";
import { Group } from "../groups/Group";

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

/**
 * A group is a judging panel assignment, not a per-stage roster (see
 * Group.ts) — a contestant only ever belongs to one, for as long as
 * they're competing. Looks up which group (if any) each of the given
 * Application ids already sits in, so callers can both show it and stop a
 * second assignment before it happens.
 */
export async function groupMembershipFor(
  applicationIds: string[],
): Promise<Map<string, { groupId: string; groupName: string }>> {
  if (!applicationIds.length) return new Map();

  const rows = await GroupCandidate.findAll({
    where: { applicationId: { [Op.in]: applicationIds } },
    attributes: ["applicationId", "groupId"],
  });
  if (!rows.length) return new Map();

  const groupIds = [...new Set(rows.map((r) => r.get("groupId") as string))];
  const groups = await Group.findAll({ where: { id: { [Op.in]: groupIds } } });
  const nameById = new Map(groups.map((g) => [g.get("id") as string, g.get("name") as string]));

  const result = new Map<string, { groupId: string; groupName: string }>();
  for (const row of rows) {
    const groupId = row.get("groupId") as string;
    result.set(row.get("applicationId") as string, {
      groupId,
      groupName: nameById.get(groupId) ?? "a group",
    });
  }
  return result;
}
