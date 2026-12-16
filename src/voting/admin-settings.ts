import express, { Request, Response } from "express";
import Joi from "joi";
import validate from "../configurations/validate";
import errorUtilities from "../configurations/error-handler";
import responseUtilities from "../configurations/response";
import { StatusCodes } from "../configurations/statusCodes";
import authenticateAdmin from "../admin/middleware/authenticate-admin";
import requireCapability from "../admin/middleware/require-capability";
import { recordActivity } from "../admin/helpers/activity.helpers";
import { getVotingWindow } from "./helpers";
import { Vote } from "./models";

// Admin / Super Admin: when voting runs, and how many votes are in.
const router = express.Router();

const send = async (response: Response, message: string) => {
  const { status, opensAt, closesAt } = await getVotingWindow();
  return responseUtilities.responseHandler(response, message, StatusCodes.OK, {
    status,
    opensAt,
    closesAt,
    totalVotes: await Vote.count(),
  });
};

router.get(
  "/settings",
  authenticateAdmin,
  requireCapability("voting.settings"),
  errorUtilities.withControllerErrorHandling(async (_request: Request, response: Response) =>
    send(response, "Voting settings fetched"),
  ),
);

router.put(
  "/settings",
  authenticateAdmin,
  requireCapability("voting.settings"),
  validate(
    Joi.object({
      opensAt: Joi.date().iso().allow(null).required(),
      closesAt: Joi.date().iso().allow(null).required(),
    }),
  ),
  errorUtilities.withControllerErrorHandling(async (request: Request, response: Response) => {
    const { opensAt, closesAt } = request.body as { opensAt: Date | null; closesAt: Date | null };
    if (Boolean(opensAt) !== Boolean(closesAt) || (opensAt && closesAt && closesAt <= opensAt)) {
      throw errorUtilities.createError(
        "Set both times, with closing after opening",
        StatusCodes.BAD_REQUEST,
      );
    }
    const { setting } = await getVotingWindow();
    await setting.update({ opensAt, closesAt, updatedBy: request.adminUser!.id });
    await recordActivity(
      request.adminUser!.id,
      "voting",
      opensAt
        ? `Set voting to run from ${opensAt.toISOString()} to ${closesAt!.toISOString()}`
        : "Cleared the voting schedule",
    );
    return send(response, "Voting settings saved");
  }),
);

export default router;
