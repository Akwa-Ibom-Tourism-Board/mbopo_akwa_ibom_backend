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

// Gated at the route via "applicants.delete" — Super Admin only, unlike
// every other applicant action (shared with Admin via "applicants.manage").
// No ON DELETE CASCADE on any of these FKs — deliberately explicit here
// instead, inside one transaction, rather than a schema-level cascade that
// could delete more than intended from some future table nobody remembered
// to check.
const deleteApplicantService = errorUtilities.withServiceErrorHandling(
  async (actorId: string, userId: string) => {
    const user = await User.findByPk(userId);
    if (!user) {
      throw errorUtilities.createError("Applicant not found", StatusCodes.NOT_FOUND);
    }

    const application = await Application.findOne({ where: { applicantId: userId } });
    const name = `${user.get("firstName")} ${user.get("lastName")}`;

    // Judging scores are real work product (a judge's record of their own
    // panel), not just this participant's data — never silently destroyed
    // by deleting the participant. Deactivate instead preserves it; mirrors
    // the same call for a staff AdminUser (see admin/users/services/
    // delete.service.ts).
    if (application) {
      const hasScores = await JudgeScore.findOne({
        where: { applicationId: application.get("id") as string },
      });
      if (hasScores) {
        throw errorUtilities.createError(
          "This participant can't be deleted — they have judging scores on record. Deactivate them instead.",
          StatusCodes.CONFLICT,
        );
      }
    }

    await database.transaction(async (transaction) => {
      if (application) {
        const applicationId = application.get("id") as string;
        // Group assignment is just an assignment, not a record worth
        // keeping once the participant themselves is gone.
        await GroupCandidate.destroy({ where: { applicationId }, transaction });
        // Attribution-only reference — the log entry (what happened) stays;
        // only the dangling link to a now-deleted application is cleared.
        await ActivityLog.update(
          { applicationId: null } as any,
          { where: { applicationId }, transaction },
        );
      }
      await Application.destroy({ where: { applicantId: userId }, transaction });
      await Notification.destroy({ where: { userId }, transaction });
      await user.destroy({ transaction });
    });

    await recordActivity(actorId, "candidates", `Deleted the account of ${name}`);

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Applicant deleted");
  },
);

export default deleteApplicantService;
