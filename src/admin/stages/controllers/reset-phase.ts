import { Request, Response } from "express";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import resetPhaseService from "../services/reset-phase.service";
import type { PhaseId } from "../../judging/phases.config";

const resetPhase = errorUtilities.withControllerErrorHandling(
  async (request: Request, response: Response) => {
    const result = await resetPhaseService(request.adminUser!.id, request.params.phase as PhaseId);
    return responseUtilities.responseHandler(
      response,
      result.message,
      result.statusCode,
      result.data,
    );
  },
);

export default resetPhase;
