import errorUtilities from "../../../configurations/error-handler";
import { User } from "../../../auth/User";
import submitApplicationService from "../../../applicants/application/services/submit.service";
import { recordActivity } from "../../helpers/activity.helpers";

/**
 * Submits a draft application on the applicant's behalf — for staff
 * assisting someone who can't finish the process themselves (e.g. by
 * phone or in person). Reuses the exact same submit path a self-service
 * submission goes through (same reference code, same confirmation
 * email/notification to the applicant, same background VIN check if one
 * was given) — this only adds who triggered it to the activity log.
 *
 * `skipCompletenessCheck` is the one deliberate deviation: Admin/Super
 * Admin may force a submission through even if required fields or the
 * three declarations are missing, for a genuinely incomplete applicant
 * staff are helping anyway. It never touches the stored field values
 * themselves (declarations stay whatever they already were — this skips
 * the check, it doesn't fabricate consent) and is always called out by
 * name in the activity log, since it's a real deviation from normal
 * policy. Left false (the default), this throws the same "Application is
 * incomplete: ..." error the applicant would see, and nothing changes.
 */
const submitForApplicantService = errorUtilities.withServiceErrorHandling(
  async (
    actorId: string,
    applicantId: string,
    skipCompletenessCheck: boolean,
  ) => {
    const result = await submitApplicationService(applicantId, {}, {
      skipCompletenessCheck,
    });

    const user = await User.findByPk(applicantId, {
      attributes: ["firstName", "lastName"],
    });
    const applicationId = result.data?.get?.("id") as string | undefined;
    await recordActivity(
      actorId,
      "candidates",
      `Submitted application on behalf of ${user?.get("firstName")} ${user?.get("lastName")}` +
        (skipCompletenessCheck
          ? " (required fields/declarations check bypassed)"
          : ""),
      applicationId ? [applicationId] : undefined,
    );

    return result;
  },
);

export default submitForApplicantService;
