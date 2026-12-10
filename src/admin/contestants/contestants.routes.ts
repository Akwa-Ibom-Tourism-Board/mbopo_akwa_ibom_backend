import express, { Request, Response } from "express";
import errorUtilities from "../../configurations/error-handler";
import responseUtilities from "../../configurations/response";
import {
  avatarSignatureService,
  setAvatarService,
  setRepresentingLgaService,
} from "./services/admin-photo-lga.service";
import Joi from "joi";
import { validateQuery, validateParams } from "../../configurations/validate";
import validate from "../../configurations/validate";
import authenticateAdmin from "../middleware/authenticate-admin";
import requireCapability from "../middleware/require-capability";
import { AKWA_IBOM_LGAS, SENATORIAL_DISTRICTS } from "../../configurations/constants";
import { PHOTO_FIELDS } from "../../configurations/cloudinary";
import { draftSchema } from "../../applicants/application/application.routes";
import { ALL_PHASE_IDS } from "../judging/phases.config";
import { CandidateJudgingStatus } from "../../applicants/application/Application";
import list from "./controllers/list";
import stats from "./controllers/stats";
import getOne from "./controllers/get-one";
import photoSignature from "./controllers/photo-signature";
import updateProfile from "./controllers/update-profile";
import updateDetails from "./controllers/update-details";
import documentSignature from "./controllers/document-signature";
import saveDocument from "./controllers/save-document";
import retryVinVerification from "./controllers/retry-vin-verification";
import setVinReason from "./controllers/set-vin-reason";
import exportUnverifiedVin from "./controllers/export-unverified-vin";
import exportVerifiedVin from "./controllers/export-verified-vin";
import { MAX_LIMIT } from "../helpers/pagination.helpers";

const router = express.Router();

const respond =
  <A extends unknown[]>(service: (...args: A) => Promise<any>, args: (request: Request) => A) =>
  errorUtilities.withControllerErrorHandling(async (request: Request, response: Response) => {
    const result = await service(...args(request));
    return responseUtilities.responseHandler(response, result.message, result.statusCode, result.data);
  });

const idParamSchema = Joi.object({ id: Joi.string().uuid().required() });

const listQuerySchema = Joi.object({
  search: Joi.string().trim().max(200).allow("").optional(),
  lga: Joi.string()
    .valid(...AKWA_IBOM_LGAS)
    .optional(),
  district: Joi.string()
    .valid(...Object.keys(SENATORIAL_DISTRICTS))
    .optional(),
  phase: Joi.string()
    .valid(...ALL_PHASE_IDS)
    .optional(),
  candidateStatus: Joi.string()
    .valid(...Object.values(CandidateJudgingStatus))
    .optional(),
  page: Joi.number().integer().min(1).optional(),
  limit: Joi.number().integer().min(1).max(MAX_LIMIT).optional(),
  // "all": a Judge sees every submitted candidate (the Auditions page)
  // rather than only their own group(s). No effect for other roles.
  scope: Joi.string().valid("group", "all").optional(),
});

const YOUTUBE_URL_PATTERN = /^https:\/\/(www\.)?(youtube\.com\/watch\?v=|youtu\.be\/)[\w-]+/;

const profileUpdateSchema = Joi.object({
  bio: Joi.string().trim().max(2000).allow("", null).optional(),
  additionalPhotos: Joi.array().items(Joi.string().uri()).max(20).optional(),
  additionalVideos: Joi.array()
    .items(
      Joi.object({
        title: Joi.string().trim().min(1).max(150).required(),
        youtubeUrl: Joi.string().pattern(YOUTUBE_URL_PATTERN).required().messages({
          "string.pattern.base": "youtubeUrl must be a youtube.com or youtu.be link",
        }),
      }),
    )
    .max(20)
    .optional(),
})
  .min(1)
  .messages({ "object.min": "Provide at least one field to update" });

const documentSignatureSchema = Joi.object({
  field: Joi.string()
    .valid(...PHOTO_FIELDS)
    .required(),
});

const saveDocumentSchema = Joi.object({
  field: Joi.string()
    .valid(...PHOTO_FIELDS)
    .required(),
  url: Joi.string().uri().required(),
  publicId: Joi.string().required(),
});

const vinReasonSchema = Joi.object({
  reason: Joi.string().trim().max(1000).allow("", null).required(),
});

// "candidates.view" is the broadest of the three candidate capabilities
// (Media included) — field-level redaction down to what each role may
// actually see happens inside serializeCandidateForViewer, not via
// separate routes per tier.
// Registered before "/:id" so neither is swallowed by the param route.
router.get(
  "/stats",
  authenticateAdmin,
  requireCapability("candidates.view"),
  stats,
);
router.get(
  "/export-unverified-vin",
  authenticateAdmin,
  requireCapability("candidates.editDetails"),
  exportUnverifiedVin,
);
router.get(
  "/export-verified-vin",
  authenticateAdmin,
  requireCapability("candidates.editDetails"),
  exportVerifiedVin,
);
router.get(
  "/",
  authenticateAdmin,
  requireCapability("candidates.view"),
  validateQuery(listQuerySchema),
  list,
);
router.get(
  "/:id",
  authenticateAdmin,
  requireCapability("candidates.view"),
  validateParams(idParamSchema),
  getOne,
);
router.post(
  "/:id/photo-signature",
  authenticateAdmin,
  requireCapability("media.upload"),
  validateParams(idParamSchema),
  photoSignature,
);
router.patch(
  "/:id/profile",
  authenticateAdmin,
  requireCapability("candidates.editPublicProfile"),
  validateParams(idParamSchema),
  validate(profileUpdateSchema),
  updateProfile,
);
router.patch(
  "/:id/details",
  authenticateAdmin,
  requireCapability("candidates.editDetails"),
  validateParams(idParamSchema),
  validate(draftSchema),
  updateDetails,
);
router.post(
  "/:id/retry-vin-verification",
  authenticateAdmin,
  requireCapability("candidates.retryVinVerification"),
  validateParams(idParamSchema),
  retryVinVerification,
);
router.patch(
  "/:id/vin-reason",
  authenticateAdmin,
  requireCapability("candidates.editDetails"),
  validateParams(idParamSchema),
  validate(vinReasonSchema),
  setVinReason,
);
router.post(
  "/:id/document-signature",
  authenticateAdmin,
  requireCapability("candidates.editDetails"),
  validateParams(idParamSchema),
  validate(documentSignatureSchema),
  documentSignature,
);
router.patch(
  "/:id/document",
  authenticateAdmin,
  requireCapability("candidates.editDetails"),
  validateParams(idParamSchema),
  validate(saveDocumentSchema),
  saveDocument,
);

// Admin / Super Admin: replace a contestant's profile photo.
router.post(
  "/:id/avatar-signature",
  authenticateAdmin,
  requireCapability("candidates.editDetails"),
  validateParams(idParamSchema),
  respond(avatarSignatureService, (r) => [r.params.id as string]),
);
router.patch(
  "/:id/avatar",
  authenticateAdmin,
  requireCapability("candidates.editDetails"),
  validateParams(idParamSchema),
  validate(
    Joi.object({
      url: Joi.string().uri({ scheme: ["https"] }).required(),
      publicId: Joi.string().trim().max(512).required(),
    }),
  ),
  respond(setAvatarService, (r) => [r.adminUser!.id, r.params.id as string, r.body]),
);

// The LGA a contestant represents — one or many at once (compile flow).
router.patch(
  "/representing-lga",
  authenticateAdmin,
  requireCapability("candidates.editDetails"),
  validate(
    Joi.object({
      items: Joi.array()
        .items(
          Joi.object({
            id: Joi.string().uuid().required(),
            lga: Joi.string()
              .valid(...AKWA_IBOM_LGAS)
              .required(),
          }),
        )
        .min(1)
        .max(500)
        .required(),
    }),
  ),
  respond(setRepresentingLgaService, (r) => [r.adminUser!.id, r.body.items]),
);

export default router;
