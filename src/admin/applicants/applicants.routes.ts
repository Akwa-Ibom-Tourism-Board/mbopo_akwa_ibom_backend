import express from "express";
import Joi from "joi";
import { validateQuery, validateParams } from "../../configurations/validate";
import validate from "../../configurations/validate";
import authenticateAdmin from "../middleware/authenticate-admin";
import requireCapability from "../middleware/require-capability";
import list from "./controllers/list";
import getOne from "./controllers/get-one";
import setActive from "./controllers/set-active";
import bulkSetActive from "./controllers/bulk-set-active";
import deleteApplicant from "./controllers/delete";
import bulkDelete from "./controllers/bulk-delete";
import submitForApplicant from "./controllers/submit-for-applicant";
import { MAX_LIMIT } from "../helpers/pagination.helpers";

const router = express.Router();

const idParamSchema = Joi.object({ id: Joi.string().uuid().required() });

const listQuerySchema = Joi.object({
  search: Joi.string().trim().max(200).allow("").optional(),
  status: Joi.string().valid("not_started", "in_progress", "submitted").optional(),
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(MAX_LIMIT).optional(),
});

const setActiveSchema = Joi.object({ active: Joi.boolean().required() });

const idsSchema = Joi.array().items(Joi.string().uuid()).min(1).required();

const bulkSetActiveSchema = Joi.object({
  ids: idsSchema,
  active: Joi.boolean().required(),
});

const bulkDeleteSchema = Joi.object({ ids: idsSchema });

const submitForApplicantSchema = Joi.object({
  // Admin/Super Admin may force a submission through even with required
  // fields or declarations missing — see submit-for-applicant.service.ts.
  // Never sent by the applicant's own self-service submit route.
  skipCompletenessCheck: Joi.boolean().optional(),
});

router.get(
  "/",
  authenticateAdmin,
  requireCapability("applicants.view"),
  validateQuery(listQuerySchema),
  list,
);
router.get(
  "/:id",
  authenticateAdmin,
  requireCapability("applicants.view"),
  validateParams(idParamSchema),
  getOne,
);
router.patch(
  "/:id/active",
  authenticateAdmin,
  requireCapability("applicants.manage"),
  validateParams(idParamSchema),
  validate(setActiveSchema),
  setActive,
);
router.post(
  "/bulk-active",
  authenticateAdmin,
  requireCapability("applicants.manage"),
  validate(bulkSetActiveSchema),
  bulkSetActive,
);
// Hard delete is Super Admin only — everything else on this router is
// shared with Admin via "applicants.manage".
router.delete(
  "/:id",
  authenticateAdmin,
  requireCapability("applicants.delete"),
  validateParams(idParamSchema),
  deleteApplicant,
);
router.post(
  "/bulk-delete",
  authenticateAdmin,
  requireCapability("applicants.delete"),
  validate(bulkDeleteSchema),
  bulkDelete,
);
// Submits a draft on the applicant's behalf — staff assisting someone who
// can't finish the process themselves. Same reference code and
// confirmation email as a normal self-submission, and the same
// completeness check unless skipCompletenessCheck is explicitly set; see
// submit-for-applicant.service.ts.
router.post(
  "/:id/submit",
  authenticateAdmin,
  requireCapability("applicants.manage"),
  validateParams(idParamSchema),
  validate(submitForApplicantSchema),
  submitForApplicant,
);

export default router;
