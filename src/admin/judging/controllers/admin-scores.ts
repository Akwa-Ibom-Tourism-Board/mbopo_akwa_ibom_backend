import { Request, Response } from "express";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import { StatusCodes } from "../../../configurations/statusCodes";
import { Application, ApplicationStatus } from "../../../applicants/application/Application";
import { candidateScoreBreakdown, phaseScoreSummaries } from "../../helpers/admin-scores.helpers";
import type { PhaseId } from "../phases.config";

export const getPhaseScores = errorUtilities.withControllerErrorHandling(
  async (request: Request, response: Response) => {
    const summaries = await phaseScoreSummaries(request.params.phase as PhaseId);
    return responseUtilities.responseHandler(
      response,
      "Scores fetched",
      StatusCodes.OK,
      Object.fromEntries(summaries),
    );
  },
);

export const getCandidateScores = errorUtilities.withControllerErrorHandling(
  async (request: Request, response: Response) => {
    const application = await Application.findByPk(request.params.applicationId as string);
    if (!application || application.get("status") !== ApplicationStatus.Submitted) {
      return responseUtilities.responseHandler(
        response,
        "Contestant not found",
        StatusCodes.NOT_FOUND,
      );
    }
    return responseUtilities.responseHandler(
      response,
      "Scores fetched",
      StatusCodes.OK,
      await candidateScoreBreakdown(application),
    );
  },
);
