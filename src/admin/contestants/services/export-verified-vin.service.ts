import { Op } from "sequelize";
import { Response } from "express";
import errorUtilities from "../../../configurations/error-handler";
import { User } from "../../../auth/User";
import { Application, ApplicationStatus } from "../../../applicants/application/Application";
import { AdminRole } from "../../users/AdminUser";
import { serializeCandidateForViewer } from "../../helpers/candidate.helpers";
import { sendXlsx, type ExportColumn } from "../../helpers/export.helpers";

type Row = ReturnType<typeof serializeCandidateForViewer>;

const COLUMNS: ExportColumn<Row>[] = [
  { header: "Name", value: (r) => r.name, width: 28 },
  { header: "Email", value: (r) => (r as any).email, width: 30 },
  { header: "Phone", value: (r) => (r as any).phone, width: 18 },
  { header: "LGA", value: (r) => r.lga, width: 20 },
  { header: "Reference code", value: (r) => r.referenceCode, width: 18 },
  { header: "Submitted at", value: (r) => r.submittedAt, width: 20 },
  { header: "VIN", value: (r) => (r as any).draftVin, width: 20 },
  { header: "VIN status", value: () => "Verified", width: 16 },
];

/**
 * Only contestants whose VIN is a confirmed match — isVinVerified: true —
 * the mirror image of export-unverified-vin.service.ts. No "reason"
 * column: a verified VIN's vinVerificationFailedReason is always cleared
 * to null the moment verification succeeds (see
 * vin-verification-queue.ts), so there's never anything to show there.
 */
const exportVerifiedVinService = errorUtilities.withServiceErrorHandling(
  async (viewerRole: AdminRole, response: Response) => {
    const applications = await Application.findAll({
      where: { status: ApplicationStatus.Submitted },
      order: [["submittedAt", "DESC"]],
    });
    const applicantIds = applications.map((app) => app.get("applicantId") as string);
    const users = await User.findAll({
      where: { id: { [Op.in]: applicantIds }, isVinVerified: true },
    });
    const userByApplicantId = new Map(users.map((u) => [u.get("id") as string, u]));

    const rows: Row[] = applications
      .map((application) => {
        const user = userByApplicantId.get(application.get("applicantId") as string);
        return user ? serializeCandidateForViewer(user, application, viewerRole) : null;
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    await sendXlsx(
      response,
      `mbopo-verified-vins-${new Date().toISOString().slice(0, 10)}.xlsx`,
      "Verified VINs",
      COLUMNS,
      rows,
    );
  },
);

export default exportVerifiedVinService;
