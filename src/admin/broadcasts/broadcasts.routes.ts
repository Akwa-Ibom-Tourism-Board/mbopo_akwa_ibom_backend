import express, { Request, Response } from "express";
import Joi from "joi";
import validate, { validateQuery } from "../../configurations/validate";
import errorUtilities from "../../configurations/error-handler";
import responseUtilities from "../../configurations/response";
import authenticateAdmin from "../middleware/authenticate-admin";
import requireCapability from "../middleware/require-capability";
import {
  listBroadcastsService,
  previewAudienceService,
  searchRecipientsService,
  sendBroadcastService,
} from "./broadcasts.service";

const router = express.Router();

const audienceSchema = Joi.object({
  kind: Joi.string()
    .valid("all", "submitted", "drafts", "not_started", "status", "groups", "users")
    .required(),
  statuses: Joi.when("kind", {
    is: "status",
    then: Joi.array()
      .items(Joi.string().valid("active", "advanced", "eliminated", "disqualified", "winner"))
      .min(1)
      .required(),
    otherwise: Joi.forbidden(),
  }),
  groupIds: Joi.when("kind", {
    is: "groups",
    then: Joi.array().items(Joi.string().uuid()).min(1).max(200).required(),
    otherwise: Joi.forbidden(),
  }),
  userIds: Joi.when("kind", {
    is: "users",
    then: Joi.array().items(Joi.string().uuid()).min(1).max(500).required(),
    otherwise: Joi.forbidden(),
  }),
}).required();

const sendSchema = Joi.object({
  title: Joi.string().trim().min(1).max(150).required(),
  body: Joi.string().trim().min(1).max(3000).required(),
  audience: audienceSchema,
  sendEmail: Joi.boolean().optional(),
});
const previewSchema = Joi.object({ audience: audienceSchema });
const listQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(100).optional(),
});
const searchQuerySchema = Joi.object({
  search: Joi.string().trim().min(2).max(100).required(),
});

const respond =
  <T extends unknown[]>(
    service: (...args: T) => Promise<any>,
    args: (request: Request) => T,
  ) =>
  errorUtilities.withControllerErrorHandling(async (request: Request, response: Response) => {
    const result = await service(...args(request));
    return responseUtilities.responseHandler(response, result.message, result.statusCode, result.data);
  });

const gate = [authenticateAdmin, requireCapability("notifications.send")];

router.get(
  "/",
  ...gate,
  validateQuery(listQuerySchema),
  respond(listBroadcastsService, (r) => [r.query as any]),
);
router.get(
  "/recipients",
  ...gate,
  validateQuery(searchQuerySchema),
  respond(searchRecipientsService, (r) => [String(r.query.search)]),
);
router.post(
  "/preview",
  ...gate,
  validate(previewSchema),
  respond(previewAudienceService, (r) => [r.body.audience]),
);
router.post(
  "/",
  ...gate,
  validate(sendSchema),
  respond(sendBroadcastService, (r) => [r.adminUser!.id, r.body]),
);

export default router;
