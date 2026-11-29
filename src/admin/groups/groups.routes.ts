import express from "express";
import Joi from "joi";
import { validateParams } from "../../configurations/validate";
import validate from "../../configurations/validate";
import authenticateAdmin from "../middleware/authenticate-admin";
import requireCapability from "../middleware/require-capability";
import list from "./controllers/list";
import getOne from "./controllers/get-one";
import create from "./controllers/create";
import update from "./controllers/update";
import deleteGroup from "./controllers/delete";
import addJudge from "./controllers/add-judge";
import removeJudge from "./controllers/remove-judge";
import addCandidates from "./controllers/add-candidates";
import removeCandidate from "./controllers/remove-candidate";

const router = express.Router();

const idParamSchema = Joi.object({ id: Joi.string().uuid().required() });
const judgeParamSchema = Joi.object({
  id: Joi.string().uuid().required(),
  judgeId: Joi.string().uuid().required(),
});
const candidateParamSchema = Joi.object({
  id: Joi.string().uuid().required(),
  applicationId: Joi.string().uuid().required(),
});

const nameSchema = Joi.object({
  name: Joi.string().trim().min(1).max(150).required(),
});
const addJudgeSchema = Joi.object({ judgeId: Joi.string().uuid().required() });
const addCandidatesSchema = Joi.object({
  applicationIds: Joi.array().items(Joi.string().uuid()).min(1).max(500).required(),
});

// Every route here is Super Admin/Admin only — judges never manage their
// own group assignments, only see the effect of them (see
// admin/helpers/judge-groups.helpers.ts, used by the candidates/stages/
// judging endpoints instead).
router.get("/", authenticateAdmin, requireCapability("groups.manage"), list);
router.get(
  "/:id",
  authenticateAdmin,
  requireCapability("groups.manage"),
  validateParams(idParamSchema),
  getOne,
);
router.post(
  "/",
  authenticateAdmin,
  requireCapability("groups.manage"),
  validate(nameSchema),
  create,
);
router.patch(
  "/:id",
  authenticateAdmin,
  requireCapability("groups.manage"),
  validateParams(idParamSchema),
  validate(nameSchema),
  update,
);
router.delete(
  "/:id",
  authenticateAdmin,
  requireCapability("groups.manage"),
  validateParams(idParamSchema),
  deleteGroup,
);

router.post(
  "/:id/judges",
  authenticateAdmin,
  requireCapability("groups.manage"),
  validateParams(idParamSchema),
  validate(addJudgeSchema),
  addJudge,
);
router.delete(
  "/:id/judges/:judgeId",
  authenticateAdmin,
  requireCapability("groups.manage"),
  validateParams(judgeParamSchema),
  removeJudge,
);

router.post(
  "/:id/candidates",
  authenticateAdmin,
  requireCapability("groups.manage"),
  validateParams(idParamSchema),
  validate(addCandidatesSchema),
  addCandidates,
);
router.delete(
  "/:id/candidates/:applicationId",
  authenticateAdmin,
  requireCapability("groups.manage"),
  validateParams(candidateParamSchema),
  removeCandidate,
);

export default router;
