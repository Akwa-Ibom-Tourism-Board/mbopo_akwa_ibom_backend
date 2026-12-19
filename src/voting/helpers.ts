import crypto from "crypto";
import configurations from "../configurations";
import errorUtilities from "../configurations/error-handler";
import { StatusCodes } from "../configurations/statusCodes";
import { VotingSetting } from "./models";

/** Keyed hash, so stored votes can't be reversed into emails or devices. */
export const voterHash = (kind: "email" | "phone" | "device" | "ip", value: string): string => {
  if (!configurations.APP_SECRET) throw new Error("APP_SECRET is not configured");
  return crypto
    .createHmac("sha256", configurations.APP_SECRET)
    .update(`vote:${kind}:${value}`)
    .digest("hex");
};

/**
 * The identity behind an address: "+anything" tags are dropped, and Gmail
 * also ignores dots, so those spellings can't each get a vote.
 */
export const canonicalEmail = (email: string): string => {
  const [local = "", domain = ""] = email.trim().toLowerCase().split("@");
  const gmail = domain === "gmail.com" || domain === "googlemail.com";
  const base = local.split("+")[0] ?? "";
  return `${gmail ? base.replace(/\./g, "") : base}@${gmail ? "gmail.com" : domain}`;
};

export type VotingStatus = "unscheduled" | "upcoming" | "open" | "closed";

export async function getVotingWindow() {
  const [setting] = await VotingSetting.findOrCreate({ where: { id: 1 }, defaults: { id: 1 } });
  const opensAt = setting.get("opensAt") as Date | null;
  const closesAt = setting.get("closesAt") as Date | null;
  const now = new Date();
  // No closing time means voting was opened by hand and runs until closed.
  const status: VotingStatus = !opensAt
    ? "unscheduled"
    : now < opensAt
      ? "upcoming"
      : !closesAt || now < closesAt
        ? "open"
        : "closed";
  const codeChannel = parseCodeChannel(setting.get("codeChannel"));
  return { setting, opensAt, closesAt, status, serverTime: now, codeChannel };
}

export type CodeChannel = "email" | "sms" | "both";

export const CODE_CHANNELS: readonly CodeChannel[] = ["email", "sms", "both"];

const parseCodeChannel = (value: unknown): CodeChannel =>
  CODE_CHANNELS.includes(value as CodeChannel) ? (value as CodeChannel) : "both";

export async function requireVotingOpen(): Promise<void> {
  const { status } = await getVotingWindow();
  if (status !== "open") {
    throw errorUtilities.createError(
      status === "closed" ? "Voting has closed" : "Voting isn't open yet",
      StatusCodes.CONFLICT,
    );
  }
}

// Mistyped or throwaway addresses never reach a real inbox. Mailing them
// produces bounces, and bounces hurt the sending domain's reputation with
// Gmail for every other voter.
const MISTYPED_DOMAINS: Record<string, string> = {
  "gmial.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gmail.con": "gmail.com",
  "gmail.co": "gmail.com",
  "gmaill.com": "gmail.com",
  "gmail.cm": "gmail.com",
  "gmal.com": "gmail.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "yahoo.con": "yahoo.com",
  "hotmial.com": "hotmail.com",
  "hotmail.con": "hotmail.com",
  "outlok.com": "outlook.com",
  "outlook.con": "outlook.com",
};
const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "10minutemail.com",
  "tempmail.com",
  "temp-mail.org",
  "yopmail.com",
  "sharklasers.com",
  "trashmail.com",
  "getnada.com",
  "dispostable.com",
  "maildrop.cc",
  "throwawaymail.com",
]);

/** A message for the voter if the address can't be right, else null. */
export const emailProblem = (email: string): string | null => {
  const domain = email.trim().toLowerCase().split("@")[1] ?? "";
  const fix = MISTYPED_DOMAINS[domain];
  if (fix) return `Did you mean @${fix}? Check your email address.`;
  if (DISPOSABLE_DOMAINS.has(domain)) return "Please use a permanent email address.";
  return null;
};

/**
 * A Nigerian mobile number as +234XXXXXXXXXX, or null if it can't be one.
 * Accepts 0803 123 4567, 803 123 4567, 234803…, +234 803….
 */
export const canonicalPhone = (raw: string): string | null => {
  let digits = raw.replace(/[^\d]/g, "");
  if (digits.startsWith("234")) digits = digits.slice(3);
  else if (digits.startsWith("0")) digits = digits.slice(1);
  return /^[789]\d{9}$/.test(digits) ? `+234${digits}` : null;
};

export interface VoterIdentity {
  channel: "email" | "sms";
  /** Where the code goes: a lower-case email or a +234 number. */
  address: string;
  /** Keyed hash that stands for this person; stored in Vote.emailHash. */
  hash: string;
}

/**
 * One voter is one email OR one phone number. The two are hashed with
 * different keys so they can never collide, and both sit in the same
 * Vote.emailHash / VoteCode.emailHash column (no schema change needed).
 */
export const voterIdentity = (input: {
  email?: string | undefined;
  phone?: string | undefined;
}): VoterIdentity => {
  if (input.phone) {
    const phone = canonicalPhone(input.phone);
    if (!phone) {
      throw errorUtilities.createError(
        "Enter a valid Nigerian mobile number, for example 0803 123 4567",
        StatusCodes.BAD_REQUEST,
      );
    }
    return { channel: "sms", address: phone, hash: voterHash("phone", phone) };
  }
  const email = (input.email ?? "").trim().toLowerCase();
  return { channel: "email", address: email, hash: voterHash("email", canonicalEmail(email)) };
};
