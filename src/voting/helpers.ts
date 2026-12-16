import crypto from "crypto";
import configurations from "../configurations";
import errorUtilities from "../configurations/error-handler";
import { StatusCodes } from "../configurations/statusCodes";
import { VotingSetting } from "./models";

/** Keyed hash, so stored votes can't be reversed into emails or devices. */
export const voterHash = (kind: "email" | "device" | "ip", value: string): string => {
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
  return { setting, opensAt, closesAt, status, serverTime: now };
}

export async function requireVotingOpen(): Promise<void> {
  const { status } = await getVotingWindow();
  if (status !== "open") {
    throw errorUtilities.createError(
      status === "closed" ? "Voting has closed" : "Voting isn't open yet",
      StatusCodes.CONFLICT,
    );
  }
}
