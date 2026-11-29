import { Request, Response } from "express";
import errorUtilities from "../../../configurations/error-handler";
import exportVerifiedVinService from "../services/export-verified-vin.service";

const exportVerifiedVin = errorUtilities.withControllerErrorHandling(
  async (request: Request, response: Response) => {
    await exportVerifiedVinService(request.adminUser!.role, response);
  },
);

export default exportVerifiedVin;
