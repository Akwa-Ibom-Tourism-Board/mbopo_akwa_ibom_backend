/**
 * Custom logger, so your own logs stand out from general logs (morgan, library
 * output, console.log) in production.
 *
 *   import log from "../configurations/logger";
 *   log("Vote counted", { candidateId });          // same as log.info
 *   log.warn("SMS cap almost reached");
 *   log.error("Termii failed", error);
 *   const voting = log.scope("voting");            // adds [voting] to each line
 *   voting("code sent");
 *
 * Every line looks like:  [MBOPO] 2026-12-19T10:00:00.000Z INFO  message
 * so it can be found with `grep MBOPO` even where colours are stripped.
 *
 * Settings (env):
 *   LOG_COLOR  colour of your logs. A name (red, green, yellow, blue, magenta,
 *              cyan, white, orange, pink, purple, lime, gray), a hex colour
 *              like #ff8800, or a 0–255 terminal colour number. Default magenta.
 *   LOG_TAG    the label at the start of each line. Default MBOPO.
 *   LOG_FORCE_COLOR  "false" turns colour off. Colour is otherwise always on,
 *              because production logs (pm2 / systemd) are not a terminal.
 */

const NAMED: Record<string, number> = {
  red: 196,
  green: 46,
  yellow: 226,
  blue: 33,
  magenta: 201,
  cyan: 51,
  white: 15,
  orange: 208,
  pink: 213,
  purple: 129,
  lime: 118,
  gray: 245,
  grey: 245,
};

const toColorCode = (value: string): string => {
  const v = value.trim().toLowerCase();
  const hex = /^#?([0-9a-f]{6})$/.exec(v);
  if (hex?.[1]) {
    const n = parseInt(hex[1], 16);
    return `38;2;${(n >> 16) & 255};${(n >> 8) & 255};${n & 255}`;
  }
  if (/^\d{1,3}$/.test(v) && Number(v) <= 255) return `38;5;${Number(v)}`;
  return `38;5;${NAMED[v] ?? NAMED.orange}`;
};

const RESET = "\x1b[0m";
const BOLD = "\x1b[1m";

type Level = "info" | "warn" | "error";
type Line = (message: unknown, ...details: unknown[]) => void;

const build = (scope?: string) => {
  const useColor = process.env.LOG_FORCE_COLOR !== "false";
  const open = useColor
    ? `\x1b[${toColorCode(process.env.LOG_COLOR ?? "orange")}m`
    : "";
  const close = useColor ? RESET : "";
  const tag = `[${process.env.LOG_TAG || "MBOPO"}]${scope ? ` [${scope}]` : ""}`;

  const write =
    (level: Level): Line =>
    (message, ...details) => {
      const head = `${open}${useColor ? BOLD : ""}${tag}${useColor ? RESET + open : ""} ${new Date().toISOString()} ${level
        .toUpperCase()
        .padEnd(5)}`;
      const text =
        message instanceof Error
          ? (message.stack ?? message.message)
          : String(message);
      // Colour wraps only our own text. Extra values are passed to console as
      // objects so they keep their normal formatting.
      const out = level === "info" ? console.log : console[level];
      out(`${head} ${text}${close}`, ...details);
    };

  const info = write("info");
  const api = Object.assign(
    (message: unknown, ...details: unknown[]) => info(message, ...details),
    {
      info,
      warn: write("warn"),
      error: write("error"),
      scope: (name: string) => build(scope ? `${scope}:${name}` : name),
    },
  );
  return api;
};

const log = build();
export default log;
