const SENSITIVE_KEYS = ["description", "body", "agenda", "attendees"];
function maskSensitive(text, enabled = true) {
  if (!enabled || !text) return text;
  if (text.length <= 8) return "***";
  return `${text.slice(0, 4)}…${text.slice(-2)} (${text.length} chars)`;
}
function safeLog(label, data, settings) {
  const mask = settings?.maskDescriptionsInLogs ?? true;
  if (!mask) {
    console.debug(`[OCR] ${label}`, data);
    return;
  }
  if (typeof data === "string") {
    console.debug(`[OCR] ${label}`, maskSensitive(data, true));
    return;
  }
  if (data && typeof data === "object") {
    const redacted = redactObject(data);
    console.debug(`[OCR] ${label}`, redacted);
    return;
  }
  console.debug(`[OCR] ${label}`, data);
}
function redactObject(obj) {
  const out = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.some((k) => key.toLowerCase().includes(k))) {
      out[key] = typeof value === "string" ? maskSensitive(value) : Array.isArray(value) ? `[${value.length} items]` : "***";
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      out[key] = redactObject(value);
    } else {
      out[key] = value;
    }
  }
  return out;
}
function stripQuery(url) {
  try {
    const u = new URL(url);
    u.search = "";
    u.hash = "";
    return u.toString();
  } catch {
    return url;
  }
}
function fastHash(input) {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
const TEAMS_HOSTS = [
  "teams.microsoft.com",
  "teams.live.com",
  "teams.cloud.microsoft"
];
const OUTLOOK_HOSTS = [
  "outlook.office.com",
  "outlook.office365.com",
  "outlook.live.com",
  "outlook.com",
  "outlook.cloud.microsoft"
];
function getHostname(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}
function isTeamsHost(url) {
  const host = getHostname(url);
  return TEAMS_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}
function isOutlookHost(url) {
  const host = getHostname(url);
  if (isTeamsHost(url)) return false;
  return OUTLOOK_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)) || host.endsWith(".cloud.microsoft") && host.startsWith("outlook.");
}
const CALENDAR_URL_HINTS = [
  /\/calendar/i,
  /\/v2\/calendar/i,
  /path=\/calendar/i,
  /module=calendar/i,
  /calendars/i,
  /entity=calendar/i,
  /deeplinkId=[^&]*calendar/i,
  /leftNav=calendar/i,
  /app=calendar/i,
  /view=calendar/i
];
function hasCalendarUrlHint(url) {
  return CALENDAR_URL_HINTS.some((p) => p.test(url));
}
function isCalendarTabUrl(url) {
  if (!url || url.startsWith("chrome://")) return false;
  if (isTeamsHost(url)) return true;
  if (isOutlookHost(url)) {
    return hasCalendarUrlHint(url);
  }
  return hasCalendarUrlHint(url);
}
function detectSourceFromUrl(url) {
  if (isTeamsHost(url)) return "teams";
  if (isOutlookHost(url)) return "outlook";
  return "unknown";
}
export {
  isTeamsHost as a,
  isOutlookHost as b,
  stripQuery as c,
  detectSourceFromUrl as d,
  fastHash as f,
  hasCalendarUrlHint as h,
  isCalendarTabUrl as i,
  safeLog as s
};
//# sourceMappingURL=urlDetection-C-sdKgEo.js.map
