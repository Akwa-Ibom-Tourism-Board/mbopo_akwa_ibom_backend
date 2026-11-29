import { Request, Response } from "express";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import submitForApplicantService from "../services/submit-for-applicant.service";

const submitForApplicant = errorUtilities.withControllerErrorHandling(
  async (request: Request, response: Response) => {
    const result = await submitForApplicantService(
      request.adminUser!.id,
      request.params.id,
      !!request.body?.skipCompletenessCheck,
    );
    return responseUtilities.responseHandler(
      response,
      result.message,
      result.statusCode,
      result.data,
    );
  },
);

export default submitForApplicant;
