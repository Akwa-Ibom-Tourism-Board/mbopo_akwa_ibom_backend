import crypto from "crypto";
import { Op, UniqueConstraintError } from "sequelize";
import { database } from "../configurations/database";
import errorUtilities from "../configurations/error-handler";
import responseUtilities from "../configurations/response";
import { StatusCodes } from "../configurations/statusCodes";
import { codeEmailBacklog, queueCodeEmail, reserveCodeEmail } from "../configurations/email-queue";
import { compareHash, hashData } from "../auth/auth.helpers";
import { Application, ApplicationStatus } from "../applicants/application/Application";
import { isVotable } from "../public/helpers/public-candidate.helpers";
import { canonicalEmail, emailProblem, getVotingWindow, requireVotingOpen, voterHash } from "./helpers";
import { Vote, VoteCode } from "./models";
import { voteCodeTemplate } from "./vote-code.template";

const CODE_TTL_MS = 10 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const SEND_WINDOW_MS = 60 * 60 * 1000;
const MAX_SENDS_PER_WINDOW = 5;
const MAX_ATTEMPTS = 5;
// Codes waiting to be emailed beyond which new requests are turned away.
const MAX_CODE_BACKLOG = Number(process.env.EMAIL_CODE_MAX_BACKLOG) || 300;

const fail = (message: string, status: number) => errorUtilities.createError(message, status);
const alreadyVoted = () => fail("You have already voted", StatusCodes.CONFLICT);

async function votableCandidate(candidateId: string): Promise<Application> {
  const application = await Application.findByPk(candidateId);
  if (!application || application.get("status") !== ApplicationStatus.Submitted) {
    throw fail("Candidate not found", StatusCodes.NOT_FOUND);
  }
  if (!isVotable(application)) {
    throw fail("Voting isn't open for this candidate", StatusCodes.BAD_REQUEST);
  }
  return application;
}

const hasVoted = async (emailHash: string, deviceHash: string) =>
  Boolean(await Vote.findOne({ where: { [Op.or]: [{ emailHash }, { deviceHash }] } }));

export interface VoteRequest {
  candidateId: string;
  email: string;
  deviceId: string;
}

/** Is there a live code for this email and candidate? (A resend needs one.) */
export const hasPendingCode = async (email: string, candidateId: string): Promise<boolean> => {
  const pending = await VoteCode.findByPk(voterHash("email", canonicalEmail(email)));
  return Boolean(
    pending &&
      pending.get("applicationId") === candidateId &&
      (pending.get("expiresAt") as Date).getTime() > Date.now(),
  );
};

/** Step 1: email a 6-digit code to prove the address is real and theirs. */
export const requestVoteCodeService = errorUtilities.withServiceErrorHandling(
  async ({ candidateId, email, deviceId }: VoteRequest) => {
    await requireVotingOpen();
    const problem = emailProblem(email);
    if (problem) throw fail(problem, StatusCodes.BAD_REQUEST);
    await votableCandidate(candidateId);
    const emailHash = voterHash("email", canonicalEmail(email));
    if (await hasVoted(emailHash, voterHash("device", deviceId))) throw alreadyVoted();
    if ((await codeEmailBacklog()) > MAX_CODE_BACKLOG) {
      throw fail(
        "Voting is very busy right now. Please try again in a few minutes.",
        StatusCodes.SERVICE_UNAVAILABLE,
      );
    }

    const now = Date.now();
    const pending = await VoteCode.findByPk(emailHash);
    const inWindow =
      pending && now - (pending.get("windowStartedAt") as Date).getTime() < SEND_WINDOW_MS;
    if (pending && now - (pending.get("lastSentAt") as Date).getTime() < RESEND_COOLDOWN_MS) {
      throw fail("Please wait a minute before asking for another code", StatusCodes.TOO_MANY_REQUESTS);
    }
    const sends = inWindow ? (pending!.get("sends") as number) : 0;
    if (sends >= MAX_SENDS_PER_WINDOW) {
      throw fail("Too many codes requested. Try again in an hour.", StatusCodes.TOO_MANY_REQUESTS);
    }

    // Gmail only takes so many emails a day from a newer sender domain.
    if (!(await reserveCodeEmail(email))) {
      throw fail(
        "We've reached today's email limit for Gmail addresses. Please try again tomorrow, or use another email address.",
        StatusCodes.SERVICE_UNAVAILABLE,
      );
    }

    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
    await VoteCode.upsert({
      emailHash,
      applicationId: candidateId,
      codeHash: await hashData(code),
      expiresAt: new Date(now + CODE_TTL_MS),
      attempts: 0,
      sends: sends + 1,
      windowStartedAt: inWindow ? pending!.get("windowStartedAt") : new Date(now),
      lastSentAt: new Date(now),
    });
    await queueCodeEmail({ to: email.trim().toLowerCase(), ...voteCodeTemplate(code) });

    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Code sent", {
      expiresInSeconds: CODE_TTL_MS / 1000,
    });
  },
);

/** Step 2: check the code and record the single vote. */
export const castVoteService = errorUtilities.withServiceErrorHandling(
  async ({ candidateId, email, deviceId, code }: VoteRequest & { code: string }, ip: string) => {
    await requireVotingOpen();
    const application = await votableCandidate(candidateId);
    const emailHash = voterHash("email", canonicalEmail(email));
    const deviceHash = voterHash("device", deviceId);
    if (await hasVoted(emailHash, deviceHash)) throw alreadyVoted();

    try {
      // Failures are returned, not thrown, inside the transaction so a wrong
      // guess is still counted; the row lock stops parallel guessing.
      const outcome = await database.transaction(async (transaction) => {
        const pending = await VoteCode.findByPk(emailHash, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        });
        if (!pending || pending.get("applicationId") !== candidateId) return "none" as const;
        if ((pending.get("expiresAt") as Date).getTime() < Date.now()) return "expired" as const;
        const attempts = pending.get("attempts") as number;
        if (attempts >= MAX_ATTEMPTS) return "locked" as const;
        if (!(await compareHash(code, pending.get("codeHash") as string))) {
          await pending.update({ attempts: attempts + 1 }, { transaction });
          return "invalid" as const;
        }

        await Vote.create(
          { applicationId: candidateId, emailHash, deviceHash, ipHash: voterHash("ip", ip) },
          { transaction },
        );
        await application.increment("voteCount", { by: 1, transaction });
        await pending.destroy({ transaction });
        return "ok" as const;
      });

      // A double submit: the first one already used up the code.
      if (outcome === "none" && (await hasVoted(emailHash, deviceHash))) throw alreadyVoted();
      if (outcome === "expired") throw fail("That code has expired. Ask for a new one.", 400);
      if (outcome === "locked") throw fail("Too many wrong tries. Ask for a new code.", 400);
      if (outcome !== "ok") throw fail("That code isn't right. Check your email.", 400);
    } catch (error) {
      // Two requests racing: the unique indexes let only one through.
      if (error instanceof UniqueConstraintError) throw alreadyVoted();
      throw error;
    }

    await application.reload();
    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Vote recorded", {
      candidateId,
      voteCount: application.get("voteCount"),
    });
  },
);

/** What the site needs to draw the countdown and the "you've voted" state. */
export const votingStateService = errorUtilities.withServiceErrorHandling(
  async (deviceId?: string) => {
    const { status, opensAt, closesAt, serverTime } = await getVotingWindow();
    const vote = deviceId
      ? await Vote.findOne({ where: { deviceHash: voterHash("device", deviceId) } })
      : null;
    return responseUtilities.handleServicesResponse(StatusCodes.OK, "Voting state fetched", {
      status,
      opensAt,
      closesAt,
      serverTime,
      votedFor: (vote?.get("applicationId") as string | undefined) ?? null,
    });
  },
);
