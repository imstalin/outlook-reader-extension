export const STORAGE_KEYS = {
  settings: "ocr_settings",
  lastExtraction: "ocr_last_extraction",
  aiCache: "ocr_ai_cache",
} as const;

export const LIMITS = {
  maxMeetings: 200,
  maxDescriptionChars: 2000,
  maxAttendees: 50,
  workDayStartMinutes: 8 * 60,
  workDayEndMinutes: 18 * 60,
  minFocusBlockMinutes: 30,
  cacheTtlMinutes: 60,
} as const;

export const AI_DEFAULTS = {
  model: "gpt-4o-mini",
  baseUrl: "https://api.openai.com/v1",
} as const;

export const OUTLOOK_CALENDAR_URL_PATTERNS = [
  /\/calendar/i,
  /path=\/calendar/i,
  /module=calendar/i,
  /calendars/i,
];

export const TEAMS_CALENDAR_URL_PATTERNS = [
  /teams\.microsoft\.com.*\/calendar/i,
  /teams\.live\.com.*\/calendar/i,
  /teams\.cloud\.microsoft/i,
  /entity=calendar/i,
  /\/v2\/calendar/i,
  /leftNav=calendar/i,
  /app=calendar/i,
];

export const TEAMS_LINK_PATTERN =
  /https?:\/\/(?:teams\.microsoft\.com|teams\.live\.com|teams\.cloud\.microsoft)\/[^\s"'<>]+/gi;

export const TIME_RANGE_PATTERN =
  /(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?)\s*[-–—]\s*(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?)/;

export const DATE_PATTERN =
  /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+\w+\s+\d{1,2}(?:,?\s+\d{4})?\b/i;
