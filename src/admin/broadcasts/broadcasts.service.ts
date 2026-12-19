import { Op, literal, type WhereOptions } from "sequelize";
import errorUtilities from "../../configurations/error-handler";
import responseUtilities from "../../configurations/response";
import { StatusCodes } from "../../configurations/statusCodes";
import { wrapEmailHtml } from "../../configurations/email";
import { queueBulkEmail } from "../../configurations/email-queue";
import { User } from "../../auth/User";
import { Application, ApplicationStatus } from "../../applicants/application/Application";
import { Notification, NotificationType } from "../../notifications/Notification";
import { invalidateUnreadCount } from "../../notifications/services/unread-count.service";
import { Group } from "../groups/Group";
import { GroupCandidate } from "../groups/GroupCandidate";
import { AdminUser } from "../users/AdminUser";
import { recordActivity } from "../helpers/activity.helpers";
import { buildPageMeta, parsePageParams } from "../helpers/pagination.helpers";
import { NotificationBroadcast, type Audience } from "./NotificationBroadcast";

const STATUS_LABELS: Record<string, string> = {
  active: "Active",
  advanced: "Advanced",
  eliminated: "Not continuing",
  disqualified: "Disqualified",
  winner: "Winner",
};

const applicantIdsWhere = async (where: WhereOptions): Promise<string[]> =>
  (await Application.findAll({ where, attributes: ["applicantId"] })).map(
    (a) => a.get("applicantId") as string,
  );

/** Every active applicant account the audience points at (deduplicated). */
async function resolveRecipients(audience: Audience): Promise<string[]> {
  let userWhere: WhereOptions;

  switch (audience.kind) {
    case "all":
      userWhere = {};
      break;
    case "submitted":
      userWhere = { id: { [Op.in]: await applicantIdsWhere({ status: ApplicationStatus.Submitted }) } };
      break;
    case "drafts":
      userWhere = { id: { [Op.in]: await applicantIdsWhere({ status: ApplicationStatus.Draft }) } };
      break;
    case "not_started":
      userWhere = { id: { [Op.notIn]: literal(`(SELECT "applicantId" FROM "Application")`) } };
      break;
    case "status":
      userWhere = {
        id: {
          [Op.in]: await applicantIdsWhere({
            status: ApplicationStatus.Submitted,
            candidateStatus: { [Op.in]: audience.statuses ?? [] },
          }),
        },
      };
      break;
    case "groups": {
      const rows = await GroupCandidate.findAll({
        where: { groupId: { [Op.in]: audience.groupIds ?? [] } },
        attributes: ["applicationId"],
      });
      const applicationIds = rows.map((r) => r.get("applicationId") as string);
      userWhere = { id: { [Op.in]: await applicantIdsWhere({ id: { [Op.in]: applicationIds } }) } };
      break;
    }
    case "users":
      userWhere = { id: { [Op.in]: audience.userIds ?? [] } };
      break;
    default:
      throw errorUtilities.createError("Unknown audience", StatusCodes.BAD_REQUEST);
  }

  const users = await User.findAll({
    where: { [Op.and]: [userWhere, { active: true }] },
    attributes: ["id"],
  });
  return [...new Set(users.map((u) => u.get("id") as string))];
}

async function describeAudience(audience: Audience): Promise<string> {
  switch (audience.kind) {
    case "all":
      return "Everyone with an account";
    case "submitted":
      return "Candidates (submitted applications)";
    case "drafts":
      return "Applicants with an unfinished draft";
    case "not_started":
      return "Registered but not started";
    case "status":
      return `Candidates: ${(audience.statuses ?? []).map((s) => STATUS_LABELS[s] ?? s).join(", ")}`;
    case "groups": {
      const groups = await Group.findAll({
        where: { id: { [Op.in]: audience.groupIds ?? [] } },
        attributes: ["name"],
      });
      return `Group${groups.length === 1 ? "" : "s"}: ${groups.map((g) => g.get("name")).join(", ")}`;
    }
    case "users": {
      const n = audience.userIds?.length ?? 0;
      return `${n} selected ${n === 1 ? "person" : "people"}`;
    }
    default:
      return "Custom audience";
  }
}

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const broadcastEmail = (firstName: string, title: string, body: string) => ({
  subject: `${title} — Mbopo Akwa Ibom`,
  htmlBody: wrapEmailHtml(
    `Hello ${escapeHtml(firstName)},<br><br>
     <strong style="color: #003922;">${escapeHtml(title)}</strong><br><br>
     <div style="padding: 14px 16px; border-left: 3px solid #003922; background: #f7f5f2;">
       ${escapeHtml(body).replace(/\n/g, "<br>")}
     </div><br>
     You can also see this message under Notifications when you sign in to your Mbopo Akwa Ibom dashboard.`,
  ),
});

export const previewAudienceService = errorUtilities.withServiceErrorHandling(
  async (audience: Audience) => {
    const ids = await resolveRecipients(audience);
    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Audience counted", {
      count: ids.length,
      label: await describeAudience(audience),
    });
  },
);

export const sendBroadcastService = errorUtilities.withServiceErrorHandling(
  async (
    staffId: string,
    input: { title: string; body: string; audience: Audience; sendEmail?: boolean },
  ) => {
    const recipientIds = await resolveRecipients(input.audience);
    if (!recipientIds.length) {
      throw errorUtilities.createError(
        "Nobody matches this audience — nothing was sent.",
        StatusCodes.BAD_REQUEST,
      );
    }
    const audienceLabel = await describeAudience(input.audience);

    const CHUNK = 1000;
    for (let i = 0; i < recipientIds.length; i += CHUNK) {
      await Notification.bulkCreate(
        recipientIds.slice(i, i + CHUNK).map(
          (userId) =>
            ({
              userId,
              title: input.title,
              body: input.body,
              type: NotificationType.System,
              read: false,
            }) as any,
        ),
      );
    }
    recipientIds.forEach(invalidateUnreadCount);

    const broadcast = await NotificationBroadcast.create({
      title: input.title,
      body: input.body,
      audience: input.audience,
      audienceLabel: audienceLabel.slice(0, 255),
      recipientCount: recipientIds.length,
      sendEmail: Boolean(input.sendEmail),
      createdBy: staffId,
    } as any);

    // Emails are best-effort: the in-app notifications are already saved.
    if (input.sendEmail) {
      const users = await User.findAll({
        where: { id: { [Op.in]: recipientIds } },
        attributes: ["email", "firstName"],
      });
      for (const user of users) {
        const template = broadcastEmail(
          (user.get("firstName") as string | null) ?? "there",
          input.title,
          input.body,
        );
        queueBulkEmail({
          to: user.get("email") as string,
          subject: template.subject,
          htmlBody: template.htmlBody,
        }).catch((error: any) =>
          console.error("Failed to queue broadcast email:", error.message),
        );
      }
    }

    await recordActivity(
      staffId,
      "notifications",
      `Sent notification "${input.title}" to ${recipientIds.length} ${recipientIds.length === 1 ? "person" : "people"} (${audienceLabel})${input.sendEmail ? " with email" : ""}`,
    );

    return responseUtilities.handleServicesResponse(StatusCodes.CREATED, "Notification sent", {
      id: broadcast.get("id"),
      recipientCount: recipientIds.length,
    });
  },
);

export const listBroadcastsService = errorUtilities.withServiceErrorHandling(
  async (query: { page?: unknown; limit?: unknown }) => {
    const { page, limit, offset } = parsePageParams({ page: query.page, limit: query.limit ?? 20 });
    const { rows, count } = await NotificationBroadcast.findAndCountAll({
      order: [["createdAt", "DESC"]],
      limit,
      offset,
    });
    const staffIds = [...new Set(rows.map((r) => r.get("createdBy") as string).filter(Boolean))];
    const staff = staffIds.length
      ? await AdminUser.findAll({
          where: { id: { [Op.in]: staffIds } },
          attributes: ["id", "firstName", "lastName"],
        })
      : [];
    const nameById = new Map(
      staff.map((s) => [s.get("id") as string, `${s.get("firstName") ?? ""} ${s.get("lastName") ?? ""}`.trim()]),
    );

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Notifications fetched", {
      entries: rows.map((r) => ({
        id: r.get("id"),
        title: r.get("title"),
        body: r.get("body"),
        audienceLabel: r.get("audienceLabel"),
        recipientCount: r.get("recipientCount"),
        sendEmail: r.get("sendEmail"),
        sentBy: nameById.get(r.get("createdBy") as string) ?? "Staff",
        createdAt: r.get("createdAt"),
      })),
      meta: buildPageMeta(page, limit, count),
    });
  },
);

/** Applicant accounts matching a name/email, for the "specific people" picker. */
export const searchRecipientsService = errorUtilities.withServiceErrorHandling(
  async (search: string) => {
    const term = `%${search.trim()}%`;
    const users = await User.findAll({
      where: {
        active: true,
        [Op.or]: [
          { firstName: { [Op.iLike]: term } },
          { lastName: { [Op.iLike]: term } },
          { email: { [Op.iLike]: term } },
          literal(`CONCAT("firstName", ' ', "lastName") ILIKE ${User.sequelize!.escape(term)}`),
        ],
      } as any,
      attributes: ["id", "firstName", "lastName", "email"],
      order: [["firstName", "ASC"]],
      limit: 20,
    });
    const apps = await Application.findAll({
      where: { applicantId: { [Op.in]: users.map((u) => u.get("id") as string) } },
      attributes: ["applicantId", "status", "referenceCode"],
    });
    const appBy = new Map(apps.map((a) => [a.get("applicantId") as string, a]));

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Recipients found", {
      users: users.map((u) => {
        const app = appBy.get(u.get("id") as string);
        return {
          id: u.get("id"),
          name: `${u.get("firstName") ?? ""} ${u.get("lastName") ?? ""}`.trim() || (u.get("email") as string),
          email: u.get("email"),
          applicationStatus: app ? app.get("status") : "not_started",
          referenceCode: app?.get("referenceCode") ?? null,
        };
      }),
    });
  },
);
