/**
 * Winston logger with sensitive-value masking.
 * Logs go to console + a per-run file under /logs.
 */

const path = require("path");
const fs = require("fs");
const winston = require("winston");

const LOGS_DIR = path.resolve(__dirname, "..", "..", "..", "logs");
if (!fs.existsSync(LOGS_DIR)) fs.mkdirSync(LOGS_DIR, { recursive: true });

const SENSITIVE_KEY_PATTERN =
  /(pass(word)?|secret|token|cookie|auth|api[_-]?key)/i;

function maskValue(value) {
  if (value == null) return value;
  const str = String(value);
  if (str.length <= 4) return "***";
  return `${str.slice(0, 2)}***${str.slice(-2)}`;
}

function maskDeep(input) {
  if (Array.isArray(input)) return input.map(maskDeep);
  if (input && typeof input === "object") {
    const out = {};
    for (const [k, v] of Object.entries(input)) {
      out[k] = SENSITIVE_KEY_PATTERN.test(k) ? maskValue(v) : maskDeep(v);
    }
    return out;
  }
  return input;
}

const maskFormat = winston.format((info) => {
  if (info && typeof info === "object") {
    for (const key of Object.keys(info)) {
      if (key === "level" || key === "message" || key === "timestamp") continue;
      info[key] = maskDeep(info[key]);
    }
    if (typeof info.message === "string") {
      info.message = info.message.replace(
        /([?&](?:password|token|secret|auth)=)([^&\s]+)/gi,
        (_m, p1) => `${p1}***`
      );
    }
  }
  return info;
})();

function createLogger({ runId = "boot", workflow = "system" } = {}) {
  const logFile = path.join(LOGS_DIR, `${workflow}-${runId}.log`);
  const logger = winston.createLogger({
    level: process.env.LOG_LEVEL || "info",
    format: winston.format.combine(
      maskFormat,
      winston.format.timestamp(),
      winston.format.errors({ stack: true }),
      winston.format.printf(({ timestamp, level, message, ...meta }) => {
        const metaStr = Object.keys(meta).length
          ? ` ${JSON.stringify(meta)}`
          : "";
        return `${timestamp} [${level.toUpperCase()}] [${workflow}:${runId}] ${message}${metaStr}`;
      })
    ),
    transports: [
      new winston.transports.Console(),
      new winston.transports.File({ filename: logFile }),
    ],
  });

  logger.logFile = logFile;
  return logger;
}

module.exports = { createLogger, maskDeep, LOGS_DIR };
