/**
 * Token-scrubbing logger.
 *
 * Always use this instead of console.log when there's any chance the value
 * being printed contains the PAT or the user's GitLab data. We don't want the
 * token to ever appear in the devtools console or page logs.
 */
let SCRUB_PATTERNS = [];

export function registerSecret(secret) {
  if (secret && typeof secret === "string" && secret.length > 4) {
    SCRUB_PATTERNS.push(secret);
  }
}

export function clearSecrets() {
  SCRUB_PATTERNS = [];
}

function scrub(value) {
  if (typeof value === "string") {
    let out = value;
    for (const s of SCRUB_PATTERNS) out = out.split(s).join("***");
    return out;
  }
  if (value && typeof value === "object") {
    try {
      let json = JSON.stringify(value);
      for (const s of SCRUB_PATTERNS) json = json.split(s).join("***");
      return JSON.parse(json);
    } catch {
      return "[unserialisable]";
    }
  }
  return value;
}

export const logger = {
  info: (...args) => console.info("[gga]", ...args.map(scrub)),
  warn: (...args) => console.warn("[gga]", ...args.map(scrub)),
  error: (...args) => console.error("[gga]", ...args.map(scrub)),
};
