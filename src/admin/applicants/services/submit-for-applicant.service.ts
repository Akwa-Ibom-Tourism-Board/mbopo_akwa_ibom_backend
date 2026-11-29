import errorUtilities from "../../../configurations/error-handler";
import { User } from "../../../auth/User";
import submitApplicationService from "../../../applicants/application/services/submit.service";
import { recordActivity } from "../../helpers/activity.helpers";

/**
 * Submits a draft application on the applicant's behalf — for staff
 * assisting someone who can't finish the process themselves (e.g. by
 * phone or in person). Reuses the exact same submit path a self-service
 * submission goes through (same completeness check, same reference code,
 * same confirmation email/notification to the applicant, same background
 * VIN check if one was given) — this only adds who triggered it to the
 * activity log. If the draft is incomplete, this throws the same
 * "Application is incomplete: ..." error the applicant would see, and
 * nothing is changed.
 */
const submitForApplicantService = errorUtilities.withServiceErrorHandling(
  async (actorId: string, applicantId: string) => {
    const result = await submitApplicationService(applicantId, {});

    const user = await User.findByPk(applicantId, {
      attributes: ["firstName", "lastName"],
    });
    const applicationId = result.data?.get?.("id") as string | undefined;
    await recordActivity(
      actorId,
      "candidates",
      `Submitted application on behalf of ${user?.get("firstName")} ${user?.get("lastName")}`,
      applicationId ? [applicationId] : undefined,
    );

    return result;
  },
);

export default submitForApplicantService;
