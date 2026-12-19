import Queue from "bull";
import configurations from ".";
import { sendEmail, warmUpEmailTransport, EmailPayload } from "./email-sender";
import {
  claimOnce,
  countGmail,
  gmailDelayForBulk,
  reserveGmailNow,
  useRedis,
} from "./email-guard";

// Every email is enqueued immediately but not sent until this long after.
const EMAIL_SEND_DELAY_MS = 5_000;
// Several emails may be sent at once, so one slow send never holds the rest.
const EMAIL_WORKER_CONCURRENCY = 5;
// Bulk mail (broadcasts, advancement notices) goes out slowly on its own
// queue. Mailbox providers such as Gmail throttle a domain that suddenly
// sends a lot, which delays every email — including sign-in codes. Capped
// per minute, one at a time, and retried minutes apart, never seconds.
const BULK_EMAILS_PER_MINUTE = Number(process.env.EMAIL_BULK_PER_MINUTE) || 30;
const BULK_RETRY_DELAY_MS = 60_000;
// ZeptoMail already retries delivery itself. These are only for our own
// request to ZeptoMail failing, so they stay few and far apart.
// Voting codes get a queue of their own, capped per minute so a rush of
// voters (or bots) can't trip Gmail's rate limit on the whole domain. Kept
// apart from bulk mail so a broadcast never delays a code.
const CODE_EMAILS_PER_MINUTE = Number(process.env.EMAIL_CODE_PER_MINUTE) || 60;

if (!configurations.REDIS_URL) {
  console.error(
    "❌ REDIS_URL is not set — queued emails will never be delivered",
  );
}

const emailQueue = new Queue("email queue", configurations.REDIS_URL!, {
  settings: {
    // Bull promotes delayed jobs with a precise per-job timer; this guard
    // interval is only the fallback safety net for when that timer is
    // missed (process restart, clock drift) — see updateDelayTimer() in
    // bull/lib/queue.js. It re-arms itself every `guardInterval` even with
    // zero jobs queued, which at the previous 1s value meant Bull polled
    // Redis once a second forever — ~2.6M commands/month from idle alone,
    // already past Upstash's 500k/month free-tier cap before a single
    // applicant signs up. 30s keeps the fallback meaningfully prompt (the
    // normal case still fires exactly on time) while cutting that idle
    // cost to ~86k/month.
    guardInterval: 30_000,
  },
});

const bulkEmailQueue = new Queue(
  "bulk email queue",
  configurations.REDIS_URL!,
  {
    limiter: { max: BULK_EMAILS_PER_MINUTE, duration: 60_000 },
    settings: { guardInterval: 60_000 },
  },
);

const codeEmailQueue = new Queue(
  "code email queue",
  configurations.REDIS_URL!,
  {
    limiter: { max: CODE_EMAILS_PER_MINUTE, duration: 60_000 },
    settings: { guardInterval: 60_000 },
  },
);

useRedis(() => emailQueue.client as any);

// Without these, a bad Redis URL fails silently and emails just vanish.
emailQueue.on("error", (error) =>
  console.error("Email queue error:", error.message),
);
bulkEmailQueue.on("error", (error) =>
  console.error("Bulk email queue error:", error.message),
);
codeEmailQueue.on("error", (error) =>
  console.error("Code email queue error:", error.message),
);
emailQueue.on("ready", () => {
  console.log("📬 Email queue connected to Redis");
  // Open the SMTP connection now so the first email doesn't pay for the
  // TLS handshake and login on top of its delay.
  warmUpEmailTransport().catch((error) =>
    console.error("Email transport warm-up failed:", error.message),
  );
});

// Opaque extra data a caller can attach to an email job, echoed back to
// every onEmailResult() subscriber once the job finally succeeds or
// exhausts its retries — lets a feature (e.g. complaint replies) know
// whether ITS email actually went out, not just that it got created and
// handed to the queue. email-queue.ts stays generic and never imports any
// feature's models itself; subscribers do the domain-specific DB update.
export type EmailMeta = Record<string, unknown>;

export type EmailResult =
  { status: "sent" } | { status: "failed"; error: string };
type EmailResultHandler = (
  result: EmailResult,
  meta: EmailMeta | undefined,
) => void | Promise<void>;

const resultHandlers: EmailResultHandler[] = [];

/** Subscribe to every queued email's final outcome (after retries are exhausted on failure). */
export const onEmailResult = (handler: EmailResultHandler): void => {
  resultHandlers.push(handler);
};

const notifyResultHandlers = (
  result: EmailResult,
  meta: EmailMeta | undefined,
): void => {
  if (!meta) return; // Nothing subscribed cares about untracked emails.
  for (const handler of resultHandlers) {
    Promise.resolve(handler(result, meta)).catch((error) =>
      console.error("Email result handler failed:", error.message),
    );
  }
};

// Returns as soon as the job is handed to Redis — callers never wait for
// the delay or the send, and an enqueue failure is logged, not thrown, so it
// can't fail the request that triggered the email. If the enqueue itself
// throws synchronously (e.g. Redis unreachable), the caller's own try/catch
// is what marks the tracked row failed — see reply.service.ts.
export const queueEmail = async (
  payload: EmailPayload,
  meta?: EmailMeta,
): Promise<void> => {
  void countGmail(payload.to);
  emailQueue
    .add(
      "sendEmail",
      { ...payload, meta },
      {
        delay: EMAIL_SEND_DELAY_MS,
        attempts: 2,
        backoff: { type: "fixed", delay: 30_000 },
        removeOnComplete: true,
        removeOnFail: true,
      },
    )
    .then((job) =>
      console.log(`Email job ${job.id} queued for ${payload.subject}`),
    )
    .catch((error) => {
      console.error("Failed to add email to queue:", error);
      notifyResultHandlers({ status: "failed", error: error.message }, meta);
    });
};

// Bulk mail: no deliberate delay, the queue's own rate limit paces it.
export const queueBulkEmail = async (
  payload: EmailPayload,
  meta?: EmailMeta,
): Promise<void> => {
  // The same person never gets the same bulk email twice within a day.
  const fingerprint = `${payload.to.toLowerCase()}:${payload.subject}`;
  if (!(await claimOnce(`bulk:${fingerprint}`, 24 * 60 * 60))) {
    console.log(`Skipped duplicate bulk email: ${payload.subject}`);
    return;
  }
  // Gmail recipients beyond today's allowance wait for a later day.
  const delay = await gmailDelayForBulk(payload.to);
  bulkEmailQueue
    .add(
      "sendEmail",
      { ...payload, meta },
      {
        delay,
        attempts: 2,
        backoff: { type: "exponential", delay: BULK_RETRY_DELAY_MS },
        removeOnComplete: true,
        removeOnFail: true,
      },
    )
    .then((job) =>
      console.log(`Bulk email job ${job.id} queued for ${payload.subject}`),
    )
    .catch((error) => {
      console.error("Failed to add email to bulk queue:", error);
      notifyResultHandlers({ status: "failed", error: error.message }, meta);
    });
};

// Voting codes expire in 10 minutes, so a code still waiting behind a long
// backlog is useless. Callers check this and turn voters away politely
// instead of queueing codes that arrive too late.
export const codeEmailBacklog = async (): Promise<number> => {
  try {
    // Jobs held back by the rate limit sit in the delayed set.
    const [waiting, delayed] = await Promise.all([
      codeEmailQueue.getWaitingCount(),
      codeEmailQueue.getDelayedCount(),
    ]);
    return waiting + delayed;
  } catch {
    return 0;
  }
};

/**
 * Called before a voting code is created. False means Gmail's allowance for
 * today is used up, so the voter is asked to try again later.
 */
export const reserveCodeEmail = (address: string): Promise<boolean> =>
  reserveGmailNow(address);

export const queueCodeEmail = async (payload: EmailPayload): Promise<void> => {
  await codeEmailQueue.add(
    "sendEmail",
    { ...payload },
    {
      // One try: a voter who gets nothing simply asks for another code.
      attempts: 1,
      removeOnComplete: true,
      removeOnFail: true,
    },
  );
};

const attachWorker = (queue: Queue.Queue, concurrency: number) => {
  queue.process("sendEmail", concurrency, async (job) => {
    const { to, subject, htmlBody, sender } = job.data as EmailPayload & {
      meta?: EmailMeta;
    };
    await sendEmail({ to, subject, htmlBody, ...(sender ? { sender } : {}) });
  });

  queue.on("completed", (job) => {
    console.log(`Email job ${job.id} completed`);
    notifyResultHandlers({ status: "sent" }, job.data?.meta);
  });

  queue.on("failed", (job, err) => {
    console.error(`Email job ${job?.id} failed: ${err.message}`);
    // Bull retries "attempts" times before firing "failed" for good — this
    // is the final, exhausted-retries outcome, not a single attempt's error.
    if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
      notifyResultHandlers(
        { status: "failed", error: err.message },
        job.data?.meta,
      );
    }
  });
};

attachWorker(emailQueue, EMAIL_WORKER_CONCURRENCY);
attachWorker(bulkEmailQueue, 1);
attachWorker(codeEmailQueue, 2);

export default {
  queueEmail,
  queueBulkEmail,
  queueCodeEmail,
  reserveCodeEmail,
  codeEmailBacklog,
  onEmailResult,
};
