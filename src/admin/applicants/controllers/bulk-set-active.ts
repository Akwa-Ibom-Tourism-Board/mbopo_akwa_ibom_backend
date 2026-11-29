import { Request, Response } from "express";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import bulkSetApplicantActiveService from "../services/bulk-set-active.service";

const bulkSetActive = errorUtilities.withControllerErrorHandling(
  async (request: Request, response: Response) => {
    const result = await bulkSetApplicantActiveService(
      request.adminUser!.id,
      request.body.ids,
      request.body.active,
    );
    return responseUtilities.responseHandler(
      response,
      result.message,
      result.statusCode,
      result.data,
    );
  },
);

export default bulkSetActive;
