import express, { Request, Response, NextFunction } from "express";
import Joi from "joi";
import { validateQuery, validateParams } from "../../configurations/validate";
import validate from "../../configurations/validate";
import authenticateAdmin from "../middleware/authenticate-admin";
import requireCapability from "../middleware/require-capability";
import { can, type Capability } from "../rbac";
import { ALL_PHASE_IDS } from "./phases.config";
import { SCORE_MIN, SCORE_MAX } from "./stages.config";
import { JudgeScoreStatus } from "./JudgeScore";
import getStages from "./controllers/get-stages";
import getJudges from "./controllers/get-judges";
import getMyScores from "./controllers/get-my-scores";
import saveScore from "./controllers/save-score";
import disqualify from "./controllers/disqualify";
import getLeaderboard from "./controllers/get-leaderboard";
import getResultsStandings from "./controllers/get-results-standings";
import getFinalizeStatus from "./controllers/get-finalize-status";
import submitResults from "./controllers/submit-results";
import submitResultsAndClose from "./controllers/submit-results-and-close";
import { getCandidateScores, getPhaseScores } from "./controllers/admin-scores";
import errorUtilities from "../../configurations/error-handler";
import responseUtilities from "../../configurations/response";
import {
  deleteJudgeScoresService,
  enterScoreService,
  getScoreEntryService,
} from "./services/score-entry.service";

const router = express.Router();

// For Auditions, whoever may decide it (Admin / Super Admin) passes too;
// every other stage needs the given capability.
const requireResultsAccess = (capability: Capability) => {
  const fallback = requireCapability(capability);
  return (request: Request, response: Response, next: NextFunction) =>
    request.params.phase === "auditions" && can(request.adminUser?.role, "results.decideAuditions")
      ? next()
      : fallback(request, response, next);
};

const applicationParamSchema = Joi.object({
  applicationId: Joi.string().uuid().required(),
});

const phaseParamSchema = Joi.object({
  phase: Joi.string()
    .valid(...ALL_PHASE_IDS)
    .required(),
});

const myScoresQuerySchema = Joi.object({
  applicationId: Joi.string().uuid().optional(),
  phase: Joi.string()
    .valid(...ALL_PHASE_IDS)
    .optional(),
});

const saveScoreSchema = Joi.object({
  applicationId: Joi.string().uuid().required(),
  roundId: Joi.string().required(),
  values: Joi.object().pattern(Joi.string(), Joi.number().min(SCORE_MIN).max(SCORE_MAX)).required(),
  status: Joi.string()
    .valid(...Object.values(JudgeScoreStatus))
    .required(),
  question: Joi.string().trim().max(1000).optional(),
  cause: Joi.string().trim().max(100).optional(),
});

const disqualifySchema = Joi.object({
  applicationIds: Joi.array().items(Joi.string().uuid()).min(1).required(),
  reason: Joi.string().trim().min(1).max(1000).required(),
});

const passedIdsSchema = Joi.object({
  passedIds: Joi.array().items(Joi.string().uuid()).min(1).required(),
});

router.get("/stages", authenticateAdmin, requireCapability("stages.view"), getStages);
router.get(
  "/judges/:phase",
  authenticateAdmin,
  requireCapability("judging.access"),
  validateParams(phaseParamSchema),
  getJudges,
);
router.get(
  "/my-scores",
  authenticateAdmin,
  requireCapability("judging.access"),
  validateQuery(myScoresQuerySchema),
  getMyScores,
);
router.post(
  "/scores",
  authenticateAdmin,
  requireCapability("judging.score"),
  validate(saveScoreSchema),
  saveScore,
);
router.post(
  "/disqualify",
  authenticateAdmin,
  requireCapability("judging.decide"),
  validate(disqualifySchema),
  disqualify,
);
router.get(
  "/leaderboard/:phase",
  authenticateAdmin,
  requireCapability("judging.leaderboard"),
  validateParams(phaseParamSchema),
  getLeaderboard,
);
router.get(
  "/results-standings/:phase",
  authenticateAdmin,
  requireResultsAccess("results.submit"),
  validateParams(phaseParamSchema),
  getResultsStandings,
);
router.get(
  "/finalize-status/:phase",
  authenticateAdmin,
  requireCapability("judging.access"),
  validateParams(phaseParamSchema),
  getFinalizeStatus,
);
router.post(
  "/results/:phase",
  authenticateAdmin,
  requireCapability("results.submit"),
  validateParams(phaseParamSchema),
  validate(passedIdsSchema),
  submitResults,
);
router.post(
  "/results/:phase/and-close",
  authenticateAdmin,
  requireResultsAccess("results.submitAnytime"),
  validateParams(phaseParamSchema),
  validate(passedIdsSchema),
  submitResultsAndClose,
);
router.get(
  "/scores/phase/:phase",
  authenticateAdmin,
  requireCapability("scores.view"),
  validateParams(phaseParamSchema),
  getPhaseScores,
);
router.get(
  "/scores/candidate/:applicationId",
  authenticateAdmin,
  requireCapability("scores.view"),
  validateParams(applicationParamSchema),
  getCandidateScores,
);
router.get(
  "/scores/entry/:applicationId",
  authenticateAdmin,
  requireCapability("scores.enter"),
  validateParams(applicationParamSchema),
  errorUtilities.withControllerErrorHandling(async (request: Request, response: Response) => {
    const result = await getScoreEntryService(request.params.applicationId as string);
    return responseUtilities.responseHandler(response, result!.message, result!.statusCode, result!.data);
  }),
);
router.post(
  "/scores/entry",
  authenticateAdmin,
  requireCapability("scores.enter"),
  validate(saveScoreSchema.keys({ judgeId: Joi.string().uuid().required() })),
  errorUtilities.withControllerErrorHandling(async (request: Request, response: Response) => {
    const { judgeId, ...input } = request.body;
    const result = await enterScoreService(request.adminUser!.id, judgeId, input);
    return responseUtilities.responseHandler(response, result!.message, result!.statusCode, result!.data);
  }),
);

// Delete a judge's Auditions scores. `scope` must be explicit, so a missing
// applicationId can never turn a single delete into a delete of everything.
router.delete(
  "/scores/entry",
  authenticateAdmin,
  requireCapability("scores.enter"),
  validateQuery(
    Joi.object({
      judgeId: Joi.string().uuid().required(),
      scope: Joi.string().valid("candidate", "all").required(),
      applicationId: Joi.string().uuid().when("scope", {
        is: "candidate",
        then: Joi.required(),
        otherwise: Joi.forbidden(),
      }),
    }),
  ),
  errorUtilities.withControllerErrorHandling(async (request: Request, response: Response) => {
    const { judgeId, applicationId } = request.validatedQuery as {
      judgeId: string;
      applicationId?: string;
    };
    const result = await deleteJudgeScoresService(request.adminUser!.id, judgeId, applicationId);
    return responseUtilities.responseHandler(response, result!.message, result!.statusCode, result!.data);
  }),
);

export default router;
