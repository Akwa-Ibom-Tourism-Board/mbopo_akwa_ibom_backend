import { Op, fn, col } from "sequelize";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { ActivityLog } from "../ActivityLog";
import { AdminUser, AdminRole } from "../../users/AdminUser";
import { parsePageParams, buildPageMeta } from "../../helpers/pagination.helpers";

export interface ActivityListQuery {
  page?: unknown;
  limit?: unknown;
  category?: string;
  actorId?: string;
  search?: string;
}

const serialize = (entry: ActivityLog, actorById: Map<string, AdminUser>) => {
  const actorId = entry.get("actorId") as string | null;
  const actor = actorId ? actorById.get(actorId) : null;
  return {
    id: entry.get("id"),
    at: entry.get("createdAt"),
    actorId,
    actorName: actor ? `${actor.get("firstName")} ${actor.get("lastName")}` : "System",
    actorRole: (actor?.get("role") as AdminRole | undefined) ?? null,
    category: entry.get("category"),
    summary: entry.get("summary"),
  };
};

// Paginated server-side. A Super Admin's own entries never reach an Admin
// viewer — filtered in the query itself, so counts and pages stay correct.
// `people` is a per-actor summary (count + latest entry) for the
// "By person" list, independent of the current page.
const listActivityService = errorUtilities.withServiceErrorHandling(
  async (viewerRole: AdminRole, query: ActivityListQuery) => {
    const { page, limit, offset } = parsePageParams({ page: query.page, limit: query.limit ?? 25 });

    const admins = await AdminUser.findAll();
    const actorById = new Map(admins.map((a) => [a.get("id") as string, a]));
    const hiddenIds =
      viewerRole === AdminRole.SuperAdmin
        ? []
        : admins
            .filter((a) => a.get("role") === AdminRole.SuperAdmin)
            .map((a) => a.get("id") as string);

    const visibility: any = hiddenIds.length
      ? { [Op.or]: [{ actorId: null }, { actorId: { [Op.notIn]: hiddenIds } }] }
      : {};

    const where: any = { ...visibility };
    if (query.category?.trim()) where.category = query.category.trim();
    if (query.actorId?.trim()) where.actorId = query.actorId.trim();
    if (query.search?.trim()) {
      const term = `%${query.search.trim()}%`;
      const matchingActors = admins
        .filter((a) =>
          `${a.get("firstName")} ${a.get("lastName")}`
            .toLowerCase()
            .includes(query.search!.trim().toLowerCase()),
        )
        .map((a) => a.get("id") as string);
      where[Op.and] = [
        {
          [Op.or]: [
            { summary: { [Op.iLike]: term } },
            ...(matchingActors.length ? [{ actorId: { [Op.in]: matchingActors } }] : []),
          ],
        },
      ];
    }

    const { rows, count } = await ActivityLog.findAndCountAll({
      where,
      order: [["createdAt", "DESC"]],
      limit,
      offset,
    });

    const grouped = (await ActivityLog.findAll({
      where: { ...visibility, actorId: { [Op.ne]: null } },
      attributes: ["actorId", [fn("COUNT", col("id")), "count"]],
      group: ["actorId"],
      raw: true,
    })) as unknown as { actorId: string; count: string }[];

    const people = await Promise.all(
      grouped.map(async (g) => {
        const last = await ActivityLog.findOne({
          where: { actorId: g.actorId },
          order: [["createdAt", "DESC"]],
        });
        return {
          actorId: g.actorId,
          count: Number(g.count),
          last: last ? serialize(last, actorById) : null,
        };
      }),
    );

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Activity fetched", {
      entries: rows.map((r) => serialize(r, actorById)),
      meta: buildPageMeta(page, limit, count),
      people,
    });
  },
);

export default listActivityService;
