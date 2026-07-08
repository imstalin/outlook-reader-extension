/**
 * Microsoft Teams Calendar DOM selectors.
 * Teams embeds calendar in various shells — use multiple fallbacks.
 */
export const TEAMS_SELECTORS = {
  CALENDAR_ROOT: [
    '[data-tid="calendar-view"]',
    '[role="main"]',
    'div[aria-label*="Calendar"]',
    '#calendar-container',
    '.calendar-view',
  ],

  EVENT_CARD: [
    '[role="button"][aria-label*="-"]', // "Title - time"
    '[data-tid="calendar-event"]',
    'div[class*="eventBar"]',
    'div[class*="event-bar"]',
    'div[class*="CalendarEvent"]',
    'button[aria-label*="AM"]',
    'button[aria-label*="PM"]',
  ],

  DAY_HEADER: [
    '[role="columnheader"]',
    'div[data-tid="day-header"]',
    'th[scope="col"]',
  ],

  VIEW_INDICATOR: [
    '[aria-selected="true"][role="tab"]',
    'button[aria-pressed="true"]',
  ],

  EVENT_DETAIL: [
    '[role="dialog"]',
    '[data-tid="event-details"]',
    'div[class*="eventDetails"]',
  ],

  DETAIL_TITLE: ['h1', 'h2', '[data-tid="event-title"]'],
  DETAIL_TIME: ['[data-tid="event-time"]', 'span[aria-label*=" to "]'],
  DETAIL_ORGANIZER: ['[aria-label*="Organizer"]', '[data-tid="organizer"]'],
  DETAIL_LOCATION: ['[aria-label*="Location"]', '[data-tid="location"]'],
  DETAIL_BODY: ['[aria-label*="Description"]', '[data-tid="event-description"]'],
  DETAIL_ATTENDEES: ['[aria-label*="Attendees"]', '[data-tid="attendees"]'],
  TEAMS_JOIN_LINK: [
    'a[href*="teams.microsoft.com"]',
    'a[href*="teams.live.com"]',
    'a[href*="teams.cloud.microsoft"]',
    'button[aria-label*="Join"]',
  ],
} as const;

export const TEAMS_VIEW_KEYWORDS = {
  day: /\bday\b|\btoday\b/i,
  week: /\bweek\b|\bwork week\b/i,
  month: /\bmonth\b/i,
} as const;
