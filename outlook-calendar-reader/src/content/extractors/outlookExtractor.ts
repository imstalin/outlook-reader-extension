import type {
  CalendarMeeting,
  CalendarViewMode,
  ExtractionConfidence,
} from "../../types/calendar";
import { LIMITS, TIME_RANGE_PATTERN } from "../../utils/constants";
import { fastHash } from "../../utils/logger";
import {
  extractLinksFromElement,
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
import { OUTLOOK_SELECTORS, OUTLOOK_VIEW_KEYWORDS } from "./outlookSelectors";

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
  statusText?: string;
  url?: string;
  confidence: ExtractionConfidence;
  extractionMethod: string;
}

function detectViewMode(root: Element): CalendarViewMode {
  const indicator = querySelectorFirst(root, OUTLOOK_SELECTORS.VIEW_INDICATOR);
  const label = textOf(indicator).toLowerCase();
  if (OUTLOOK_VIEW_KEYWORDS.day.test(label)) return "day";
  if (OUTLOOK_VIEW_KEYWORDS.week.test(label)) return "week";
  if (OUTLOOK_VIEW_KEYWORDS.month.test(label)) return "month";

  const url = location.href.toLowerCase();
  if (/view=day|dailyview/i.test(url)) return "day";
  if (/view=week|weeklyview/i.test(url)) return "week";
  if (/view=month/i.test(url)) return "month";

  // Heuristic: week view has multiple column headers
  const headers = querySelectorAllUnion(root, OUTLOOK_SELECTORS.DAY_HEADER);
  if (headers.length >= 5) return "week";
  return "unknown";
}

function parseAriaLabelEvent(ariaLabel: string, fallbackDate: string): PartialMeeting | null {
  if (!ariaLabel || ariaLabel.length < 3) return null;

  const range = parseTimeRange(ariaLabel);
  let title = ariaLabel;
  let date = fallbackDate;

  if (range) {
    title = ariaLabel.replace(TIME_RANGE_PATTERN, "").replace(/^[,;\s]+|[,;\s]+$/g, "");
    const commaParts = title.split(",").map((p) => p.trim());
    if (commaParts.length >= 2) {
      title = commaParts[0];
      const maybeDate = parseDateFromText(commaParts.slice(1).join(", "));
      if (maybeDate) date = maybeDate;
      else if (commaParts[1] && !parseTimeRange(commaParts[1])) {
        // second part might be location
      }
    }
  }

  const parsedDate = parseDateFromText(ariaLabel) || date;
  if (!title) return null;

  const startMinutes = range?.startMinutes ?? 0;
  const endMinutes = range?.endMinutes ?? startMinutes + 30;

  return {
    title: normalizeWhitespace(title),
    date: parsedDate,
    startMinutes,
    endMinutes,
    startLabel: range?.startLabel || "",
    endLabel: range?.endLabel || "",
    location: extractLocationFromText(ariaLabel),
    teamsLink: findTeamsLink(ariaLabel),
    confidence: range ? "high" : "medium",
    extractionMethod: "outlook-aria-label",
  };
}

function extractLocationFromText(text: string): string | undefined {
  const locMatch = text.match(/(?:Location|Room|@)\s*[:\-]?\s*([^,;]+)/i);
  return locMatch ? normalizeWhitespace(locMatch[1]) : undefined;
}

function parseEventElement(el: Element, fallbackDate: string): PartialMeeting | null {
  const aria = el.getAttribute("aria-label") || "";
  const visible = getVisibleText(el);
  const source = aria || visible;

  if (aria) {
    const parsed = parseAriaLabelEvent(aria, fallbackDate);
    if (parsed) return parsed;
  }

  const range = parseTimeRange(source);
  if (!range && source.length < 4) return null;

  const title = normalizeWhitespace(
    source.replace(TIME_RANGE_PATTERN, "").split(",")[0] || "Untitled meeting"
  );

  return {
    title: title || "Untitled meeting",
    date: parseDateFromText(source) || fallbackDate,
    startMinutes: range?.startMinutes ?? 0,
    endMinutes: range?.endMinutes ?? (range?.startMinutes ?? 0) + 30,
    startLabel: range?.startLabel || "",
    endLabel: range?.endLabel || "",
    teamsLink: findTeamsLink(source),
    location: extractLocationFromText(source),
    confidence: range ? "medium" : "low",
    extractionMethod: "outlook-visible-text",
  };
}

function enrichFromDetailPane(meeting: PartialMeeting): PartialMeeting {
  const detail = querySelectorFirst(document, OUTLOOK_SELECTORS.EVENT_DETAIL);
  if (!detail) return meeting;

  const title = textOf(querySelectorFirst(detail, OUTLOOK_SELECTORS.DETAIL_TITLE));
  const timeText = textOf(querySelectorFirst(detail, OUTLOOK_SELECTORS.DETAIL_TIME));
  const organizer = textOf(querySelectorFirst(detail, OUTLOOK_SELECTORS.DETAIL_ORGANIZER));
  const location = textOf(querySelectorFirst(detail, OUTLOOK_SELECTORS.DETAIL_LOCATION));
  const description = textOf(querySelectorFirst(detail, OUTLOOK_SELECTORS.DETAIL_BODY));
  const joinEl = querySelectorFirst(detail, OUTLOOK_SELECTORS.TEAMS_JOIN_LINK);

  const attendeeEls = querySelectorAllUnion(detail, OUTLOOK_SELECTORS.DETAIL_ATTENDEES);
  const attendees = attendeeEls
    .map((a) => textOf(a))
    .filter((t) => t && !/attendees?/i.test(t))
    .slice(0, LIMITS.maxAttendees);

  const range = parseTimeRange(timeText);
  const links = joinEl ? extractLinksFromElement(joinEl) : [];

  return {
    ...meeting,
    title: title || meeting.title,
    date: parseDateFromText(timeText) || meeting.date,
    startMinutes: range?.startMinutes ?? meeting.startMinutes,
    endMinutes: range?.endMinutes ?? meeting.endMinutes,
    startLabel: range?.startLabel || meeting.startLabel,
    endLabel: range?.endLabel || meeting.endLabel,
    organizer: organizer || meeting.organizer,
    location: location || meeting.location,
    description: description?.slice(0, LIMITS.maxDescriptionChars) || meeting.description,
    attendees: attendees.length ? attendees : meeting.attendees,
    teamsLink: links.find((l) => /teams\.(microsoft|live)\.com/i.test(l)) || meeting.teamsLink,
    confidence: "high",
    extractionMethod: `${meeting.extractionMethod}+detail`,
  };
}

function toCalendarMeeting(partial: PartialMeeting): CalendarMeeting {
  const id = fastHash(
    `${partial.title}|${partial.date}|${partial.startMinutes}|${partial.endMinutes}`
  );
  return {
    id,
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
    statusText: partial.statusText,
    source: "outlook",
    confidence: partial.confidence,
    url: partial.url || location.href,
    extractionMethod: partial.extractionMethod,
  };
}

/** Fallback: scan any visible elements that look like timed events. */
function manualVisibleScan(root: Element, fallbackDate: string): PartialMeeting[] {
  const candidates = Array.from(root.querySelectorAll("[aria-label], [role='button'], [role='gridcell']"));
  const out: PartialMeeting[] = [];

  for (const el of candidates) {
    if (!isElementVisible(el)) continue;
    const label = el.getAttribute("aria-label") || getVisibleText(el);
    if (!label || label.length < 5) continue;
    if (!parseTimeRange(label) && !/\d{1,2}:\d{2}/.test(label)) continue;
    const parsed = parseEventElement(el, fallbackDate);
    if (parsed) out.push(parsed);
  }
  return out;
}

export function extractOutlookCalendar(manualScan = false): {
  meetings: CalendarMeeting[];
  view: CalendarViewMode;
  warnings: string[];
} {
  const warnings: string[] = [];
  const fallbackDate = todayIsoDate();

  const root =
    querySelectorFirst(document, OUTLOOK_SELECTORS.CALENDAR_ROOT) || document.body;
  const view = detectViewMode(root);

  let partials: PartialMeeting[] = [];

  const cards = querySelectorAllUnion(root, OUTLOOK_SELECTORS.EVENT_CARD);
  for (const card of cards) {
    if (!isElementVisible(card)) continue;
    const parsed = parseEventElement(card, fallbackDate);
    if (parsed) partials.push(parsed);
  }

  if (partials.length === 0 || manualScan) {
    warnings.push(
      manualScan
        ? "Manual visible-page scan mode active."
        : "Primary Outlook selectors found no events — running fallback scan."
    );
    partials.push(...manualVisibleScan(root, fallbackDate));
  }

  // Try to infer dates for week view from column headers
  if (view === "week") {
    partials = assignWeekColumnDates(root, partials, warnings);
  }

  partials = uniqueBy(partials, (p) =>
    `${p.title}|${p.date}|${p.startMinutes}|${p.endMinutes}`.toLowerCase()
  );

  const meetings = partials
    .slice(0, LIMITS.maxMeetings)
    .map((p) => toCalendarMeeting(enrichFromDetailPane(p)));

  if (meetings.length === 0) {
    warnings.push(
      "No meetings extracted. Open Outlook Calendar day/week view and ensure events are visible."
    );
  }

  return { meetings, view, warnings };
}

function assignWeekColumnDates(
  root: Element,
  partials: PartialMeeting[],
  warnings: string[]
): PartialMeeting[] {
  const headers = querySelectorAllUnion(root, OUTLOOK_SELECTORS.DAY_HEADER);
  const dateByColumn: string[] = [];

  for (const h of headers) {
    const label = textOf(h);
    const d = parseDateFromText(label);
    if (d) dateByColumn.push(d);
  }

  if (dateByColumn.length === 0) {
    warnings.push("Week view detected but day headers could not be parsed.");
    return partials;
  }

  // Without precise column mapping, spread unknown-date meetings across parsed headers
  let idx = 0;
  return partials.map((p) => {
    if (p.date !== todayIsoDate() || parseDateFromText(p.title)) return p;
    const assigned = dateByColumn[idx % dateByColumn.length];
    idx++;
    return { ...p, date: assigned, confidence: p.confidence === "high" ? "medium" : "low" };
  });
}
