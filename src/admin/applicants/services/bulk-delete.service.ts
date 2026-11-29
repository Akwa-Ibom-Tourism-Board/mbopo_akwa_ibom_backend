import { Op } from "sequelize";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { database } from "../../../configurations/database";
import { User } from "../../../auth/User";
import { Application } from "../../../applicants/application/Application";
import { Notification } from "../../../notifications/Notification";
import { JudgeScore } from "../../judging/JudgeScore";
import { GroupCandidate } from "../../groups/GroupCandidate";
import { ActivityLog } from "../../activity/ActivityLog";
import { recordActivity } from "../../helpers/activity.helpers";

// Gated at the route via "applicants.delete" — Super Admin only. Each id is
// handled independently: one participant with judging scores on record
// doesn't block the rest of the batch — it's reported back as "blocked"
// instead (see delete.service.ts for why scores specifically block a
// delete rather than being silently destroyed).
const bulkDeleteApplicantService = errorUtilities.withServiceErrorHandling(
  async (actorId: string, userIds: string[]) => {
    const users = await User.findAll({ where: { id: { [Op.in]: userIds } } });
    if (!users.length) {
      throw errorUtilities.createError("No matching applicants found", StatusCodes.NOT_FOUND);
    }

    const deleted: string[] = [];
    const blocked: { id: string; name: string }[] = [];

    for (const user of users) {
      const id = user.get("id") as string;
      const name = `${user.get("firstName")} ${user.get("lastName")}`;
      const application = await Application.findOne({ where: { applicantId: id } });

      if (application) {
        const hasScores = await JudgeScore.findOne({
          where: { applicationId: application.get("id") as string },
        });
        if (hasScores) {
          blocked.push({ id, name });
          continue;
        }
      }

      await database.transaction(async (transaction) => {
        if (application) {
          const applicationId = application.get("id") as string;
          await GroupCandidate.destroy({ where: { applicationId }, transaction });
          await ActivityLog.update(
            { applicationId: null } as any,
            { where: { applicationId }, transaction },
          );
        }
        await Application.destroy({ where: { applicantId: id }, transaction });
        await Notification.destroy({ where: { userId: id }, transaction });
        await user.destroy({ transaction });
      });
      deleted.push(name);
    }

    if (deleted.length) {
      await recordActivity(
        actorId,
        "candidates",
        `Deleted ${deleted.length} applicant account${deleted.length === 1 ? "" : "s"} (${deleted.join(", ")})`,
      );
    }

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Bulk delete complete", {
      deleted: deleted.length,
      blocked,
    });
  },
);

export default bulkDeleteApplicantService;
