/**
 * Outlook Web Calendar DOM selectors.
 * Microsoft frequently changes class names — prefer role/aria strategies.
 * Update selectors when Outlook UI changes; see docs/TESTING-CHECKLIST.md.
 */
export const OUTLOOK_SELECTORS = {
  /** Calendar grid / main surface */
  CALENDAR_ROOT: [
    '[role="main"]',
    '[data-app-section="Calendar"]',
    'div[aria-label*="Calendar"]',
    "#app",
    ".customScrollBar",
  ],

  /** Individual event cards in day/week views */
  EVENT_CARD: [
    '[role="button"][aria-label*=","]', // often "Title, time, location"
    '[data-automation-id="eventTile"]',
    '[data-automation-id="calendarEvent"]',
    'div[class*="eventCard"]',
    'div[class*="EventCard"]',
    'div[class*="calendarItem"]',
    'div[aria-label*="AM"][aria-label*="PM"]',
    'div[aria-label*="am"][aria-label*="pm"]',
  ],

  /** Week/day column headers with dates */
  DAY_HEADER: [
    '[role="columnheader"]',
    'div[aria-label*="Monday"]',
    'div[aria-label*="Tuesday"]',
    'div[aria-label*="Wednesday"]',
    'div[aria-label*="Thursday"]',
    'div[aria-label*="Friday"]',
    'div[aria-label*="Saturday"]',
    'div[aria-label*="Sunday"]',
    '[data-automation-id="dayHeader"]',
  ],

  /** Active view toggle hints */
  VIEW_INDICATOR: [
    '[aria-selected="true"][role="tab"]',
    'button[aria-pressed="true"]',
    '[data-automation-id="viewSwitcher"] button[aria-selected="true"]',
  ],

  /** Event detail flyout / reading pane */
  EVENT_DETAIL: [
    '[role="dialog"]',
    '[data-automation-id="eventDetails"]',
    'div[aria-label*="Event details"]',
    '.ReadingPaneContents',
  ],

  DETAIL_TITLE: [
    'h1',
    'h2',
    '[data-automation-id="eventTitle"]',
    '[aria-label*="Subject"]',
  ],

  DETAIL_TIME: [
    '[data-automation-id="eventTime"]',
    'span[aria-label*=" to "]',
    'div[aria-label*=" to "]',
  ],

  DETAIL_ORGANIZER: [
    '[aria-label*="Organizer"]',
    '[data-automation-id="organizer"]',
  ],

  DETAIL_LOCATION: [
    '[aria-label*="Location"]',
    '[data-automation-id="location"]',
  ],

  DETAIL_BODY: [
    '[aria-label*="Description"]',
    '[data-automation-id="eventBody"]',
    'div[class*="description"]',
  ],

  DETAIL_ATTENDEES: [
    '[aria-label*="Attendees"]',
    '[data-automation-id="attendees"]',
    '[role="listitem"]',
  ],

  TEAMS_JOIN_LINK: [
    'a[href*="teams.microsoft.com"]',
    'a[href*="teams.live.com"]',
    'button[aria-label*="Join"]',
  ],
} as const;

export const OUTLOOK_VIEW_KEYWORDS = {
  day: /\bday\b|\btoday\b|\bdaily\b/i,
  week: /\bweek\b|\bwork week\b|\bweekly\b/i,
  month: /\bmonth\b/i,
} as const;
