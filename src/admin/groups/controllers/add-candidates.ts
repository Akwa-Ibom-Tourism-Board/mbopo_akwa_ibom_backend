import { Request, Response } from "express";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import addGroupCandidatesService from "../services/add-candidates.service";

const addCandidates = errorUtilities.withControllerErrorHandling(
  async (request: Request, response: Response) => {
    const result = await addGroupCandidatesService(
      request.adminUser!.id,
      request.params.id,
      request.body.applicationIds,
    );
    return responseUtilities.responseHandler(
      response,
      result.message,
      result.statusCode,
      result.data,
    );
  },
);

export default addCandidates;
