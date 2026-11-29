import { Request, Response } from "express";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import removeGroupJudgeService from "../services/remove-judge.service";

const removeJudge = errorUtilities.withControllerErrorHandling(
  async (request: Request, response: Response) => {
    const result = await removeGroupJudgeService(
      request.adminUser!.id,
      request.params.id,
      request.params.judgeId,
    );
    return responseUtilities.responseHandler(
      response,
      result.message,
      result.statusCode,
      result.data,
    );
  },
);

export default removeJudge;
