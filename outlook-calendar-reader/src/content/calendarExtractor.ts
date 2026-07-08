import type {
  CalendarMeeting,
  CalendarSource,
  ExtractionResult,
} from "../types/calendar";
import { stripQuery } from "../utils/logger";
import {
  detectSourceFromUrl,
  hasCalendarUrlHint,
  isOutlookHost,
  isTeamsHost,
} from "../utils/urlDetection";
import { uniqueBy } from "./utils/domUtils";
import { extractOutlookCalendar } from "./extractors/outlookExtractor";
import { extractTeamsCalendar } from "./extractors/teamsExtractor";

export function detectCalendarSource(url = location.href): CalendarSource {
  // teams.cloud.microsoft must be checked before generic cloud.microsoft
  if (isTeamsHost(url)) {
    if (
      hasCalendarUrlHint(url) ||
      document.title.toLowerCase().includes("calendar") ||
      document.querySelector('[aria-label*="Calendar"], [data-tid="calendar-view"]')
    ) {
      return "teams";
    }
    // Teams SPA: allow scan on any Teams web tab (user may be on Calendar nav)
    return "teams";
  }

  if (isOutlookHost(url)) {
    if (
      hasCalendarUrlHint(url) ||
      document.title.toLowerCase().includes("calendar")
    ) {
      return "outlook";
    }
  }

  // Fallback for legacy detection
  if (detectSourceFromUrl(url) !== "unknown" && hasCalendarUrlHint(url)) {
    return detectSourceFromUrl(url);
  }

  return "unknown";
}

export function isCalendarPage(url = location.href): boolean {
  if (isTeamsHost(url)) return true;
  if (isOutlookHost(url)) {
    return (
      hasCalendarUrlHint(url) ||
      document.title.toLowerCase().includes("calendar")
    );
  }
  return detectCalendarSource(url) !== "unknown";
}

function dedupeMeetings(meetings: CalendarMeeting[]): CalendarMeeting[] {
  return uniqueBy(meetings, (m) =>
    `${m.title.toLowerCase()}|${m.date}|${m.startMinutes}|${m.endMinutes}`
  );
}

function computeOverallConfidence(meetings: CalendarMeeting[]): number {
  if (meetings.length === 0) return 0;
  const scores = { high: 90, medium: 60, low: 30 };
  const total = meetings.reduce((sum, m) => sum + scores[m.confidence], 0);
  return Math.round(total / meetings.length);
}

/** Scroll calendar container to trigger lazy-loaded events, then restore. */
export async function triggerLazyLoad(root: Element | Document = document): Promise<void> {
  const scrollables = [
    root.querySelector('[role="main"]'),
    root.querySelector(".customScrollBar"),
    document.scrollingElement,
  ].filter(Boolean) as HTMLElement[];

  for (const el of scrollables) {
    const original = el.scrollTop;
    el.scrollTop = Math.min(el.scrollHeight, original + 400);
    await new Promise((r) => setTimeout(r, 150));
    el.scrollTop = original;
  }
}

export async function extractCalendar(options?: {
  manualScan?: boolean;
  lazyLoad?: boolean;
}): Promise<ExtractionResult> {
  const manualScan = options?.manualScan ?? false;
  const lazyLoad = options?.lazyLoad ?? true;

  if (lazyLoad && !manualScan) {
    await triggerLazyLoad();
  }

  const source = detectCalendarSource();
  const warnings: string[] = [];

  if (source === "unknown") {
    const hint =
      isTeamsHost(location.href) && !document.querySelector('[data-tid="calendar-view"], [aria-label*="Calendar"]')
        ? "Open the Calendar view in Teams (left nav), then click Refresh."
        : "Active page is not recognized as Outlook or Teams Calendar. Navigate to a calendar view and retry.";
    return {
      meetings: [],
      source: "unknown",
      view: "unknown",
      extractedAt: new Date().toISOString(),
      pageUrl: stripQuery(location.href),
      warnings: [hint],
      manualScan,
      overallConfidence: 0,
    };
  }

  const extracted =
    source === "teams"
      ? extractTeamsCalendar(manualScan)
      : extractOutlookCalendar(manualScan);

  warnings.push(...extracted.warnings);

  const meetings = dedupeMeetings(extracted.meetings).sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.startMinutes - b.startMinutes;
  });

  return {
    meetings,
    source,
    view: extracted.view,
    extractedAt: new Date().toISOString(),
    pageUrl: stripQuery(location.href),
    warnings,
    manualScan,
    overallConfidence: computeOverallConfidence(meetings),
  };
}
