// Keeps outgoing mail within what Gmail will accept from a domain that is
// still building a reputation, and stops the same email going out twice.
// Everything lives in Redis (via the email queue's own connection), so it is
// shared by every server process. If Redis is unreachable each check lets
// the email through: a possible extra email is better than a lost code.

type RedisLike = {
  set: (...args: any[]) => Promise<any>;
  incr: (key: string) => Promise<number>;
  decr: (key: string) => Promise<number>;
  get: (key: string) => Promise<string | null>;
  expire: (key: string, seconds: number) => Promise<any>;
};

let provider: (() => RedisLike) | undefined;
/** The email queue hands over its Redis connection. */
export const useRedis = (next: () => RedisLike): void => {
  provider = next;
};
const redis = (): RedisLike => {
  if (!provider) throw new Error("email guard has no Redis connection");
  return provider();
};

/**
 * True the first time `key` is seen in `seconds`, false while it is still
 * remembered. Use it so the same email, or a code resend, is not repeated.
 */
export const claimOnce = async (
  key: string,
  seconds: number,
): Promise<boolean> => {
  try {
    return (
      (await redis().set(`email:once:${key}`, "1", "EX", seconds, "NX")) ===
      "OK"
    );
  } catch {
    return true;
  }
};

const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);
export const isGmail = (address: string): boolean =>
  GMAIL_DOMAINS.has(address.trim().toLowerCase().split("@")[1] ?? "");

// Gmail emails allowed per day, rising as the domain proves itself:
// days 1–2: 3,000, 3–4: 6,000, 5–7: 10,000, then 15,000 doubling every two days.
// EMAIL_GMAIL_DAILY_CAP replaces the whole schedule with one fixed number.
const capForDay = (day: number): number => {
  const fixed = Number(process.env.EMAIL_GMAIL_DAILY_CAP);
  if (fixed > 0) return fixed;
  if (day <= 2) return 3_000;
  if (day <= 4) return 6_000;
  if (day <= 7) return 10_000;
  return Math.min(100_000, 15_000 * 2 ** Math.floor((day - 8) / 2));
};
// Bulk mail may only use this share of a day's allowance, so a broadcast
// can't use up the room that voting codes and sign-in codes need.
const BULK_SHARE = 0.5;

const DAY_MS = 24 * 60 * 60 * 1000;
const dayStart = (ms: number) => Math.floor(ms / DAY_MS) * DAY_MS; // UTC
const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

// Day 1 is the first day Gmail mail is sent (or EMAIL_GMAIL_WARMUP_START,
// as YYYY-MM-DD).
async function warmupStart(): Promise<number> {
  const configured = Date.parse(process.env.EMAIL_GMAIL_WARMUP_START ?? "");
  if (!Number.isNaN(configured)) return dayStart(configured);
  const today = dayKey(Date.now());
  await redis().set("email:gmail:start", today, "NX");
  return dayStart(
    Date.parse((await redis().get("email:gmail:start")) ?? today),
  );
}

async function capOn(dayMs: number): Promise<number> {
  const day =
    Math.floor((dayStart(dayMs) - (await warmupStart())) / DAY_MS) + 1;
  return capForDay(Math.max(1, day));
}

const counterKey = (dayMs: number) => `email:gmail:count:${dayKey(dayMs)}`;

// Takes one of today's Gmail slots; false when today's allowance is used up.
// `share` limits how much of the day's allowance the caller may use.
async function takeSlot(dayMs: number, share: number): Promise<boolean> {
  const key = counterKey(dayMs);
  const limit = Math.floor((await capOn(dayMs)) * share);
  const used = await redis().incr(key);
  await redis().expire(key, 3 * 24 * 60 * 60);
  if (used > limit) {
    await redis().decr(key);
    return false;
  }
  return true;
}

/** A voting code or similar, wanted right now. False: Gmail is full today. */
export const reserveGmailNow = async (address: string): Promise<boolean> => {
  if (!isGmail(address)) return true;
  try {
    return await takeSlot(Date.now(), 1);
  } catch {
    return true;
  }
};

/** Counts a Gmail email that must go out regardless (sign-in, registration). */
export const countGmail = async (address: string): Promise<void> => {
  if (!isGmail(address)) return;
  try {
    const key = counterKey(Date.now());
    await redis().incr(key);
    await redis().expire(key, 3 * 24 * 60 * 60);
  } catch {
    /* best effort */
  }
};

/**
 * Bulk mail: how many milliseconds to wait. Today if there is room, else the
 * first later day that has some, spread across that day rather than sent in a
 * burst when it starts.
 */
export const gmailDelayForBulk = async (address: string): Promise<number> => {
  if (!isGmail(address)) return 0;
  try {
    const now = Date.now();
    for (let ahead = 0; ahead < 30; ahead++) {
      const day = dayStart(now) + ahead * DAY_MS;
      if (await takeSlot(day, BULK_SHARE)) {
        if (ahead === 0) return 0;
        const used = Number(await redis().get(counterKey(day))) || 1;
        const limit = Math.max(1, Math.floor((await capOn(day)) * BULK_SHARE));
        return day - now + Math.floor((used / limit) * DAY_MS * 0.9);
      }
    }
  } catch {
    /* fall through */
  }
  return 0;
};

/**
 * Takes one unit of a named daily allowance (UTC day). False once `cap` is
 * used up. Used to cap text messages, which cost money.
 */
export const reserveDaily = async (name: string, cap: number): Promise<boolean> => {
  try {
    const key = `quota:${name}:${dayKey(Date.now())}`;
    const used = await redis().incr(key);
    await redis().expire(key, 2 * 24 * 60 * 60);
    if (used > cap) {
      await redis().decr(key);
      return false;
    }
    return true;
  } catch {
    return true;
  }
};
