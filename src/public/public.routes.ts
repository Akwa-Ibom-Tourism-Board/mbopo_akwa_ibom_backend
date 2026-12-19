import express, { NextFunction, Request, Response } from "express";
import rateLimit from "express-rate-limit";
import Joi from "joi";
import validate, { validateQuery, validateParams } from "../configurations/validate";
import verifyCaptcha from "../configurations/captcha";
import errorUtilities from "../configurations/error-handler";
import responseUtilities from "../configurations/response";
import {
  castVoteService,
  hasPendingCode,
  requestVoteCodeService,
  votingStateService,
} from "../voting/vote.service";
import { AKWA_IBOM_LGAS } from "../configurations/constants";
import listCandidates from "./controllers/list-candidates";
import getCandidate from "./controllers/get-candidate";
import getNews from "./controllers/get-news";
import getSponsors from "./controllers/get-sponsors";

const router = express.Router();

// A reference code (MAI-2026-123456); ids are still accepted so links shared
// before the change keep working.
const candidateParamSchema = Joi.object({
  id: Joi.alternatives(
    Joi.string().uuid(),
    Joi.string().pattern(/^MAI-\d{4}-\d{6}$/i),
  ).required(),
});

const listQuerySchema = Joi.object({
  lga: Joi.string()
    .valid(...AKWA_IBOM_LGAS)
    .optional(),
});

// One voter is an email address or a phone number, never both.
const voterSchema = Joi.object({
  candidateId: Joi.string().uuid().required(),
  email: Joi.string().trim().email().max(254),
  phone: Joi.string().trim().min(10).max(20),
  deviceId: Joi.string().uuid().required(),
}).xor("email", "phone");

// Looser than the sign-in limiter on purpose: many phones share one mobile
// carrier IP. The per-email limits in vote.service.ts do the fine control.
const voteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: "Too many requests, please try again in a minute",
  standardHeaders: true,
  legacyHeaders: false,
});

// Each request emails someone, so this is much tighter than voteLimiter.
const codeLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 10,
  message: "Too many code requests, please try again in a few minutes",
  standardHeaders: true,
  legacyHeaders: false,
});

// Asking again for the code already sent to the same address needs no new
// captcha — the first request passed one, and resends are limited to one a
// minute and five an hour per address.
const captchaUnlessResend = async (request: Request, response: Response, next: NextFunction) => {
  const { resend, email, phone, candidateId } = request.body ?? {};
  if (resend === true && typeof candidateId === "string") {
    try {
      const who = typeof phone === "string" ? { phone } : { email: String(email ?? "") };
      if (await hasPendingCode(who, candidateId)) return next();
    } catch {
      /* fall back to the captcha */
    }
  }
  return verifyCaptcha(request, response, next);
};

const reply = (response: Response, result: any) =>
  responseUtilities.responseHandler(response, result.message, result.statusCode, result.data);

// Entirely unauthenticated — this is the public voting site's own API.
router.get("/candidates", validateQuery(listQuerySchema), listCandidates);
router.get("/candidates/:id", validateParams(candidateParamSchema), getCandidate);
router.get(
  "/voting",
  validateQuery(Joi.object({ deviceId: Joi.string().uuid().optional() })),
  errorUtilities.withControllerErrorHandling(async (request: Request, response: Response) =>
    reply(response, await votingStateService(request.validatedQuery!.deviceId)),
  ),
);
// The only public writes. Captcha guards the step that sends email.
router.post(
  "/votes/code",
  voteLimiter,
  codeLimiter,
  captchaUnlessResend,
  validate(voterSchema.keys({ resend: Joi.boolean().optional() })),
  errorUtilities.withControllerErrorHandling(async (request: Request, response: Response) =>
    reply(response, await requestVoteCodeService(request.body)),
  ),
);
router.post(
  "/votes",
  voteLimiter,
  validate(voterSchema.keys({ code: Joi.string().pattern(/^\d{6}$/).required() })),
  errorUtilities.withControllerErrorHandling(async (request: Request, response: Response) =>
    reply(response, await castVoteService(request.body, request.ip ?? "")),
  ),
);

router.get("/news", getNews);
router.get("/sponsors", getSponsors);

export default router;
