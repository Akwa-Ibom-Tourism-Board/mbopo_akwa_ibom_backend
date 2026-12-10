import { Op } from "sequelize";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { User } from "../../../auth/User";
import { Application, ApplicationStatus } from "../../../applicants/application/Application";
import {
  assertValidUploadReference,
  signUpload,
  slugify,
} from "../../../configurations/cloudinary";
import { recordActivity } from "../../helpers/activity.helpers";

async function loadContestant(applicationId: string) {
  const application = await Application.findByPk(applicationId);
  if (!application || application.get("status") !== ApplicationStatus.Submitted) {
    throw errorUtilities.createError("Contestant not found", StatusCodes.NOT_FOUND);
  }
  const user = await User.findByPk(application.get("applicantId") as string);
  if (!user) {
    throw errorUtilities.createError("Contestant not found", StatusCodes.NOT_FOUND);
  }
  return { application, user };
}

const nameOf = (user: User) =>
  [user.get("firstName"), user.get("lastName")].filter(Boolean).join(" ") || "a contestant";

/** Signed upload for replacing a contestant's profile photo (avatar). */
export const avatarSignatureService = errorUtilities.withServiceErrorHandling(
  async (applicationId: string) => {
    const { user } = await loadContestant(applicationId);
    return responseUtilities.handleServicesResponse(
      StatusCodes.OK,
      "Signature issued",
      signUpload(user.get("id") as string, "avatar", slugify(nameOf(user))),
    );
  },
);

/**
 * Admin override of the profile photo. Unlike the contestant's own upload,
 * this is allowed even after NIN verification has locked the photo.
 */
export const setAvatarService = errorUtilities.withServiceErrorHandling(
  async (staffId: string, applicationId: string, input: { url: string; publicId: string }) => {
    const { user } = await loadContestant(applicationId);
    assertValidUploadReference(user.get("id") as string, "avatar", input.url, input.publicId);
    await user.update({ avatarUrl: input.url, avatarPublicId: input.publicId } as any);
    await recordActivity(staffId, "candidates", `Changed ${nameOf(user)}'s profile photo`, [
      applicationId,
    ]);
    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Profile photo updated", {
      photo: input.url,
    });
  },
);

/** Sets the local government each listed contestant represents. */
export const setRepresentingLgaService = errorUtilities.withServiceErrorHandling(
  async (staffId: string, items: { id: string; lga: string }[]) => {
    const applications = await Application.findAll({
      where: { id: { [Op.in]: items.map((i) => i.id) }, status: ApplicationStatus.Submitted },
    });
    if (applications.length !== new Set(items.map((i) => i.id)).size) {
      throw errorUtilities.createError("Contestant not found", StatusCodes.NOT_FOUND);
    }
    const byId = new Map(applications.map((a) => [a.get("id") as string, a]));
    const users = await User.findAll({
      where: { id: { [Op.in]: applications.map((a) => a.get("applicantId") as string) } },
      attributes: ["id", "firstName", "lastName"],
    });
    const userById = new Map(users.map((u) => [u.get("id") as string, u]));

    const changed: string[] = [];
    for (const item of items) {
      const application = byId.get(item.id)!;
      const current =
        (application.get("representingLga") as string | null) ??
        (application.get("localGovernment") as string | null);
      if (current === item.lga) continue;
      await application.update({ representingLga: item.lga } as any);
      const user = userById.get(application.get("applicantId") as string);
      await recordActivity(
        staffId,
        "candidates",
        `Set ${user ? nameOf(user) : "a contestant"} to represent ${item.lga}${current ? ` (was ${current})` : ""}`,
        [item.id],
      );
      changed.push(item.id);
    }

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Representing LGA saved", {
      changed: changed.length,
    });
  },
);
