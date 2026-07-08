/** Shared URL/host detection for Outlook Web and Teams (incl. teams.cloud.microsoft). */

export const TEAMS_HOSTS = [
  "teams.microsoft.com",
  "teams.live.com",
  "teams.cloud.microsoft",
] as const;

export const OUTLOOK_HOSTS = [
  "outlook.office.com",
  "outlook.office365.com",
  "outlook.live.com",
  "outlook.com",
  "outlook.cloud.microsoft",
] as const;

export function getHostname(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

export function isTeamsHost(url: string): boolean {
  const host = getHostname(url);
  return TEAMS_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
}

export function isOutlookHost(url: string): boolean {
  const host = getHostname(url);
  if (isTeamsHost(url)) return false;
  return (
    OUTLOOK_HOSTS.some((h) => host === h || host.endsWith(`.${h}`)) ||
    (host.endsWith(".cloud.microsoft") && host.startsWith("outlook."))
  );
}

/** URL path/query hints that the Calendar module is active. */
export const CALENDAR_URL_HINTS = [
  /\/calendar/i,
  /\/v2\/calendar/i,
  /path=\/calendar/i,
  /module=calendar/i,
  /calendars/i,
  /entity=calendar/i,
  /deeplinkId=[^&]*calendar/i,
  /leftNav=calendar/i,
  /app=calendar/i,
  /view=calendar/i,
] as const;

export function hasCalendarUrlHint(url: string): boolean {
  return CALENDAR_URL_HINTS.some((p) => p.test(url));
}

/**
 * Background-side: is this tab eligible for calendar extraction?
 * Teams web (incl. teams.cloud.microsoft) is always eligible — calendar is an in-app view.
 * Outlook requires a calendar URL hint or outlook host with calendar path.
 */
export function isCalendarTabUrl(url: string): boolean {
  if (!url || url.startsWith("chrome://")) return false;

  if (isTeamsHost(url)) return true;

  if (isOutlookHost(url)) {
    return hasCalendarUrlHint(url);
  }

  return hasCalendarUrlHint(url);
}

export function detectSourceFromUrl(url: string): "outlook" | "teams" | "unknown" {
  if (isTeamsHost(url)) return "teams";
  if (isOutlookHost(url)) return "outlook";
  return "unknown";
}

export const TEAMS_JOIN_HOSTS =
  /https?:\/\/(?:teams\.microsoft\.com|teams\.live\.com|teams\.cloud\.microsoft)\/[^\s"'<>]+/gi;
