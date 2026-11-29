import { Request, Response } from "express";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import removeGroupCandidateService from "../services/remove-candidate.service";

const removeCandidate = errorUtilities.withControllerErrorHandling(
  async (request: Request, response: Response) => {
    const result = await removeGroupCandidateService(
      request.adminUser!.id,
      request.params.id,
      request.params.applicationId,
    );
    return responseUtilities.responseHandler(
      response,
      result.message,
      result.statusCode,
      result.data,
    );
  },
);

export default removeCandidate;
