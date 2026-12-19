import express, { Request, Response } from "express";
import Joi from "joi";
import { Op } from "sequelize";
import validate from "../configurations/validate";
import errorUtilities from "../configurations/error-handler";
import responseUtilities from "../configurations/response";
import { StatusCodes } from "../configurations/statusCodes";
import authenticateAdmin from "../admin/middleware/authenticate-admin";
import requireCapability from "../admin/middleware/require-capability";
import { recordActivity } from "../admin/helpers/activity.helpers";
import { database } from "../configurations/database";
import { Application } from "../applicants/application/Application";
import { CODE_CHANNELS, getVotingWindow, type CodeChannel } from "./helpers";
import { Vote, VoteCode } from "./models";

// Admin / Super Admin: when voting runs, and how many votes are in.
const router = express.Router();

const send = async (response: Response, message: string) => {
  const { status, opensAt, closesAt, codeChannel } = await getVotingWindow();
  return responseUtilities.responseHandler(response, message, StatusCodes.OK, {
    status,
    opensAt,
    closesAt,
    codeChannel,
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

// Which channel voting codes are sent by: email only, text message only, or both.
router.put(
  "/settings/code-channel",
  authenticateAdmin,
  requireCapability("voting.settings"),
  validate(Joi.object({ codeChannel: Joi.string().valid(...CODE_CHANNELS).required() })),
  errorUtilities.withControllerErrorHandling(async (request: Request, response: Response) => {
    const { codeChannel } = request.body as { codeChannel: CodeChannel };
    const { setting } = await getVotingWindow();
    await setting.update({ codeChannel, updatedBy: request.adminUser!.id });
    await recordActivity(
      request.adminUser!.id,
      "voting",
      `Set voting codes to be sent by ${codeChannel === "both" ? "email and text message" : codeChannel === "sms" ? "text message only" : "email only"}`,
    );
    return send(response, "Voting code channel saved");
  }),
);

// Opens voting immediately. A scheduled closing time that is still ahead is
// kept; otherwise voting stays open until it is closed.
router.post(
  "/settings/open",
  authenticateAdmin,
  requireCapability("voting.settings"),
  errorUtilities.withControllerErrorHandling(async (request: Request, response: Response) => {
    const { setting, status, closesAt, serverTime } = await getVotingWindow();
    if (status === "open") {
      throw errorUtilities.createError("Voting is already open", StatusCodes.CONFLICT);
    }
    await setting.update({
      opensAt: serverTime,
      closesAt: status === "upcoming" ? closesAt : null,
      updatedBy: request.adminUser!.id,
    });
    await recordActivity(request.adminUser!.id, "voting", "Opened voting");
    return send(response, "Voting is open");
  }),
);

router.post(
  "/settings/close",
  authenticateAdmin,
  requireCapability("voting.settings"),
  errorUtilities.withControllerErrorHandling(async (request: Request, response: Response) => {
    const { setting, status, serverTime } = await getVotingWindow();
    if (status !== "open") {
      throw errorUtilities.createError("Voting isn't open", StatusCodes.CONFLICT);
    }
    await setting.update({ closesAt: serverTime, updatedBy: request.adminUser!.id });
    await recordActivity(request.adminUser!.id, "voting", "Closed voting");
    return send(response, "Voting is closed");
  }),
);

// Permanently removes every vote, so everyone can vote again.
router.post(
  "/settings/reset-votes",
  authenticateAdmin,
  requireCapability("voting.settings"),
  errorUtilities.withControllerErrorHandling(async (request: Request, response: Response) => {
    const removed = await database.transaction(async (transaction) => {
      // Holds back votes being cast right now, so counts can't drift.
      await database.query('LOCK TABLE "Vote" IN EXCLUSIVE MODE', { transaction });
      const count = await Vote.count({ transaction });
      await Vote.destroy({ where: {}, transaction });
      await VoteCode.destroy({ where: {}, transaction });
      await Application.update(
        { voteCount: 0 },
        { where: { voteCount: { [Op.ne]: 0 } }, transaction },
      );
      return count;
    });
    await recordActivity(request.adminUser!.id, "voting", `Reset all votes (${removed} removed)`);
    return send(response, "All votes have been reset");
  }),
);

export default router;
