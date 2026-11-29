import { Request, Response } from "express";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import deleteGroupService from "../services/delete.service";

const deleteGroup = errorUtilities.withControllerErrorHandling(
  async (request: Request, response: Response) => {
    const result = await deleteGroupService(request.adminUser!.id, request.params.id);
    return responseUtilities.responseHandler(
      response,
      result.message,
      result.statusCode,
      result.data,
    );
  },
);

export default deleteGroup;
