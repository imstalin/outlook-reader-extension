import type { CalendarMeeting, CalendarViewMode } from "../../types/calendar";
import { LIMITS, TIME_RANGE_PATTERN } from "../../utils/constants";
import { fastHash } from "../../utils/logger";
import {
  findTeamsLink,
  getVisibleText,
  isElementVisible,
  normalizeWhitespace,
  querySelectorAllUnion,
  querySelectorFirst,
  textOf,
  uniqueBy,
} from "../utils/domUtils";
import {
  isoDateTime,
  parseDateFromText,
  parseTimeRange,
  todayIsoDate,
} from "../utils/dateTime";
import { TEAMS_SELECTORS, TEAMS_VIEW_KEYWORDS } from "./teamsSelectors";

interface PartialMeeting {
  title: string;
  date: string;
  startMinutes: number;
  endMinutes: number;
  startLabel: string;
  endLabel: string;
  organizer?: string;
  location?: string;
  teamsLink?: string;
  description?: string;
  attendees?: string[];
  confidence: "high" | "medium" | "low";
  extractionMethod: string;
}

function detectViewMode(root: Element): CalendarViewMode {
  const indicator = querySelectorFirst(root, TEAMS_SELECTORS.VIEW_INDICATOR);
  const label = textOf(indicator).toLowerCase();
  if (TEAMS_VIEW_KEYWORDS.day.test(label)) return "day";
  if (TEAMS_VIEW_KEYWORDS.week.test(label)) return "week";
  if (TEAMS_VIEW_KEYWORDS.month.test(label)) return "month";

  const headers = querySelectorAllUnion(root, TEAMS_SELECTORS.DAY_HEADER);
  if (headers.length >= 5) return "week";
  return "unknown";
}

function parseTeamsEvent(el: Element, fallbackDate: string): PartialMeeting | null {
  const aria = el.getAttribute("aria-label") || "";
  const visible = getVisibleText(el);
  const source = aria || visible;
  if (!source || source.length < 3) return null;

  const range = parseTimeRange(source);
  let title = source;

  // Teams often uses "Title - 10:00 AM - 10:30 AM"
  if (range) {
    title = source.replace(TIME_RANGE_PATTERN, "").replace(/\s*[-–—]\s*$/, "").trim();
  }

  const dashSplit = title.split(/\s[-–—]\s/);
  if (dashSplit.length >= 2 && !range) {
    const maybeRange = parseTimeRange(dashSplit.slice(1).join(" - "));
    if (maybeRange) {
      return {
        title: normalizeWhitespace(dashSplit[0]),
        date: parseDateFromText(source) || fallbackDate,
        startMinutes: maybeRange.startMinutes,
        endMinutes: maybeRange.endMinutes,
        startLabel: maybeRange.startLabel,
        endLabel: maybeRange.endLabel,
        teamsLink: findTeamsLink(source),
        confidence: "high",
        extractionMethod: "teams-dash-format",
      };
    }
  }

  if (!range) return null;

  return {
    title: normalizeWhitespace(title.split(",")[0] || "Untitled meeting"),
    date: parseDateFromText(source) || fallbackDate,
    startMinutes: range.startMinutes,
    endMinutes: range.endMinutes,
    startLabel: range.startLabel,
    endLabel: range.endLabel,
    teamsLink: findTeamsLink(source),
    confidence: aria ? "high" : "medium",
    extractionMethod: "teams-aria-label",
  };
}

function toCalendarMeeting(partial: PartialMeeting): CalendarMeeting {
  return {
    id: fastHash(`${partial.title}|${partial.date}|${partial.startMinutes}`),
    title: partial.title,
    date: partial.date,
    startTime: partial.startLabel || isoDateTime(partial.date, partial.startMinutes),
    endTime: partial.endLabel || isoDateTime(partial.date, partial.endMinutes),
    startMinutes: partial.startMinutes,
    endMinutes: partial.endMinutes,
    organizer: partial.organizer,
    attendees: partial.attendees,
    location: partial.location,
    teamsLink: partial.teamsLink,
    description: partial.description,
    source: "teams",
    confidence: partial.confidence,
    url: location.href,
    extractionMethod: partial.extractionMethod,
  };
}

function manualVisibleScan(root: Element, fallbackDate: string): PartialMeeting[] {
  const out: PartialMeeting[] = [];
  for (const el of root.querySelectorAll("[aria-label], [role='button']")) {
    if (!isElementVisible(el)) continue;
    const parsed = parseTeamsEvent(el, fallbackDate);
    if (parsed) out.push(parsed);
  }
  return out;
}

export function extractTeamsCalendar(manualScan = false): {
  meetings: CalendarMeeting[];
  view: CalendarViewMode;
  warnings: string[];
} {
  const warnings: string[] = [];
  const fallbackDate = todayIsoDate();
  const root = querySelectorFirst(document, TEAMS_SELECTORS.CALENDAR_ROOT) || document.body;
  const view = detectViewMode(root);

  let partials: PartialMeeting[] = [];
  for (const card of querySelectorAllUnion(root, TEAMS_SELECTORS.EVENT_CARD)) {
    if (!isElementVisible(card)) continue;
    const parsed = parseTeamsEvent(card, fallbackDate);
    if (parsed) partials.push(parsed);
  }

  if (partials.length === 0 || manualScan) {
    warnings.push(
      manualScan
        ? "Manual visible-page scan mode active."
        : "Primary Teams selectors found no events — running fallback scan."
    );
    partials.push(...manualVisibleScan(root, fallbackDate));
  }

  partials = uniqueBy(partials, (p) =>
    `${p.title}|${p.date}|${p.startMinutes}`.toLowerCase()
  );

  const meetings = partials.slice(0, LIMITS.maxMeetings).map(toCalendarMeeting);

  if (meetings.length === 0) {
    warnings.push(
      "No meetings extracted. Open Teams Calendar day/week view and ensure events are visible."
    );
  }

  return { meetings, view, warnings };
}
