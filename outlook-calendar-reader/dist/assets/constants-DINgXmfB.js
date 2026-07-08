const STORAGE_KEYS = {
  settings: "ocr_settings",
  lastExtraction: "ocr_last_extraction"
};
const LIMITS = {
  maxMeetings: 200,
  maxDescriptionChars: 2e3,
  maxAttendees: 50,
  workDayStartMinutes: 8 * 60,
  workDayEndMinutes: 18 * 60,
  minFocusBlockMinutes: 30,
  cacheTtlMinutes: 60
};
const AI_DEFAULTS = {
  model: "gpt-4o-mini",
  baseUrl: "https://api.openai.com/v1"
};
const TIME_RANGE_PATTERN = /(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?)\s*[-–—]\s*(\d{1,2}:\d{2}\s*(?:AM|PM|am|pm)?)/;
const DATE_PATTERN = /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+\w+\s+\d{1,2}(?:,?\s+\d{4})?\b/i;
export {
  AI_DEFAULTS as A,
  DATE_PATTERN as D,
  LIMITS as L,
  STORAGE_KEYS as S,
  TIME_RANGE_PATTERN as T
};
//# sourceMappingURL=constants-DINgXmfB.js.map
