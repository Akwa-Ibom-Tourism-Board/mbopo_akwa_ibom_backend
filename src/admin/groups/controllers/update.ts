import { Request, Response } from "express";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import updateGroupService from "../services/update.service";

const update = errorUtilities.withControllerErrorHandling(
  async (request: Request, response: Response) => {
    const result = await updateGroupService(
      request.adminUser!.id,
      request.params.id,
      request.body.name,
    );
    return responseUtilities.responseHandler(
      response,
      result.message,
      result.statusCode,
      result.data,
    );
  },
);

export default update;
