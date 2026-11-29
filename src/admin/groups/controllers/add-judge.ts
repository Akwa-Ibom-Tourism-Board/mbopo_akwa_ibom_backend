import { Request, Response } from "express";
import errorUtilities from "../../../configurations/error-handler";
import responseUtilities from "../../../configurations/response";
import addGroupJudgeService from "../services/add-judge.service";

const addJudge = errorUtilities.withControllerErrorHandling(
  async (request: Request, response: Response) => {
    const result = await addGroupJudgeService(
      request.adminUser!.id,
      request.params.id,
      request.body.judgeId,
    );
    return responseUtilities.responseHandler(
      response,
      result.message,
      result.statusCode,
      result.data,
    );
  },
);

export default addJudge;
