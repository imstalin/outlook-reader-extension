import { f as fastHash, a as isTeamsHost, b as isOutlookHost, h as hasCalendarUrlHint, c as stripQuery, d as detectSourceFromUrl } from "./urlDetection-C-sdKgEo.js";
import { L as LIMITS, T as TIME_RANGE_PATTERN } from "./constants-DINgXmfB.js";
import { t as todayIsoDate, p as parseTimeRange, a as parseDateFromText, i as isoDateTime } from "./dateTime-B1uBkytO.js";
import { M as MSG } from "./messages-BHZx8eeC.js";
function querySelectorFirst(root, selectors) {
  for (const sel of selectors) {
    try {
      const el = root.querySelector(sel);
      if (el) return el;
    } catch {
    }
  }
  return null;
}
function querySelectorAllUnion(root, selectors) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const sel of selectors) {
    try {
      for (const el of root.querySelectorAll(sel)) {
        if (!seen.has(el)) {
          seen.add(el);
          out.push(el);
        }
      }
    } catch {
    }
  }
  return out;
}
function normalizeWhitespace(text) {
  return text.replace(/\s+/g, " ").trim();
}
function textOf(el) {
  if (!el) return "";
  const aria = el.getAttribute("aria-label");
  const title = el.getAttribute("title");
  const txt = (el.textContent || "").trim();
  return normalizeWhitespace(aria || title || txt);
}
function getVisibleText(el) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      const style = window.getComputedStyle(parent);
      if (style.display === "none" || style.visibility === "hidden") {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  const parts = [];
  while (walker.nextNode()) {
    const t = (walker.currentNode.textContent || "").trim();
    if (t) parts.push(t);
  }
  return normalizeWhitespace(parts.join(" "));
}
function isElementVisible(el) {
  if (!(el instanceof HTMLElement)) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const style = window.getComputedStyle(el);
  return style.visibility !== "hidden" && style.display !== "none" && style.opacity !== "0";
}
function findTeamsLink(text) {
  const m = text.match(
    /https?:\/\/(?:teams\.microsoft\.com|teams\.live\.com|teams\.cloud\.microsoft)\/[^\s"'<>]+/i
  );
  return m?.[0];
}
function extractLinksFromElement(el) {
  const links = [];
  if (el instanceof HTMLAnchorElement && el.href) links.push(el.href);
  for (const a of el.querySelectorAll("a[href]")) {
    if (a instanceof HTMLAnchorElement && a.href) links.push(a.href);
  }
  return links;
}
function uniqueBy(items, keyFn) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of items) {
    const key = keyFn(item);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}
const OUTLOOK_SELECTORS = {
  /** Calendar grid / main surface */
  CALENDAR_ROOT: [
    '[role="main"]',
    '[data-app-section="Calendar"]',
    'div[aria-label*="Calendar"]',
    "#app",
    ".customScrollBar"
  ],
  /** Individual event cards in day/week views */
  EVENT_CARD: [
    '[role="button"][aria-label*=","]',
    // often "Title, time, location"
    '[data-automation-id="eventTile"]',
    '[data-automation-id="calendarEvent"]',
    'div[class*="eventCard"]',
    'div[class*="EventCard"]',
    'div[class*="calendarItem"]',
    'div[aria-label*="AM"][aria-label*="PM"]',
    'div[aria-label*="am"][aria-label*="pm"]'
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
    '[data-automation-id="dayHeader"]'
  ],
  /** Active view toggle hints */
  VIEW_INDICATOR: [
    '[aria-selected="true"][role="tab"]',
    'button[aria-pressed="true"]',
    '[data-automation-id="viewSwitcher"] button[aria-selected="true"]'
  ],
  /** Event detail flyout / reading pane */
  EVENT_DETAIL: [
    '[role="dialog"]',
    '[data-automation-id="eventDetails"]',
    'div[aria-label*="Event details"]',
    ".ReadingPaneContents"
  ],
  DETAIL_TITLE: [
    "h1",
    "h2",
    '[data-automation-id="eventTitle"]',
    '[aria-label*="Subject"]'
  ],
  DETAIL_TIME: [
    '[data-automation-id="eventTime"]',
    'span[aria-label*=" to "]',
    'div[aria-label*=" to "]'
  ],
  DETAIL_ORGANIZER: [
    '[aria-label*="Organizer"]',
    '[data-automation-id="organizer"]'
  ],
  DETAIL_LOCATION: [
    '[aria-label*="Location"]',
    '[data-automation-id="location"]'
  ],
  DETAIL_BODY: [
    '[aria-label*="Description"]',
    '[data-automation-id="eventBody"]',
    'div[class*="description"]'
  ],
  DETAIL_ATTENDEES: [
    '[aria-label*="Attendees"]',
    '[data-automation-id="attendees"]',
    '[role="listitem"]'
  ],
  TEAMS_JOIN_LINK: [
    'a[href*="teams.microsoft.com"]',
    'a[href*="teams.live.com"]',
    'button[aria-label*="Join"]'
  ]
};
const OUTLOOK_VIEW_KEYWORDS = {
  day: /\bday\b|\btoday\b|\bdaily\b/i,
  week: /\bweek\b|\bwork week\b|\bweekly\b/i,
  month: /\bmonth\b/i
};
function detectViewMode$1(root) {
  const indicator = querySelectorFirst(root, OUTLOOK_SELECTORS.VIEW_INDICATOR);
  const label = textOf(indicator).toLowerCase();
  if (OUTLOOK_VIEW_KEYWORDS.day.test(label)) return "day";
  if (OUTLOOK_VIEW_KEYWORDS.week.test(label)) return "week";
  if (OUTLOOK_VIEW_KEYWORDS.month.test(label)) return "month";
  const url = location.href.toLowerCase();
  if (/view=day|dailyview/i.test(url)) return "day";
  if (/view=week|weeklyview/i.test(url)) return "week";
  if (/view=month/i.test(url)) return "month";
  const headers = querySelectorAllUnion(root, OUTLOOK_SELECTORS.DAY_HEADER);
  if (headers.length >= 5) return "week";
  return "unknown";
}
function parseAriaLabelEvent(ariaLabel, fallbackDate) {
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
      else if (commaParts[1] && !parseTimeRange(commaParts[1])) ;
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
    extractionMethod: "outlook-aria-label"
  };
}
function extractLocationFromText(text) {
  const locMatch = text.match(/(?:Location|Room|@)\s*[:\-]?\s*([^,;]+)/i);
  return locMatch ? normalizeWhitespace(locMatch[1]) : void 0;
}
function parseEventElement(el, fallbackDate) {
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
    extractionMethod: "outlook-visible-text"
  };
}
function enrichFromDetailPane(meeting) {
  const detail = querySelectorFirst(document, OUTLOOK_SELECTORS.EVENT_DETAIL);
  if (!detail) return meeting;
  const title = textOf(querySelectorFirst(detail, OUTLOOK_SELECTORS.DETAIL_TITLE));
  const timeText = textOf(querySelectorFirst(detail, OUTLOOK_SELECTORS.DETAIL_TIME));
  const organizer = textOf(querySelectorFirst(detail, OUTLOOK_SELECTORS.DETAIL_ORGANIZER));
  const location2 = textOf(querySelectorFirst(detail, OUTLOOK_SELECTORS.DETAIL_LOCATION));
  const description = textOf(querySelectorFirst(detail, OUTLOOK_SELECTORS.DETAIL_BODY));
  const joinEl = querySelectorFirst(detail, OUTLOOK_SELECTORS.TEAMS_JOIN_LINK);
  const attendeeEls = querySelectorAllUnion(detail, OUTLOOK_SELECTORS.DETAIL_ATTENDEES);
  const attendees = attendeeEls.map((a) => textOf(a)).filter((t) => t && !/attendees?/i.test(t)).slice(0, LIMITS.maxAttendees);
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
    location: location2 || meeting.location,
    description: description?.slice(0, LIMITS.maxDescriptionChars) || meeting.description,
    attendees: attendees.length ? attendees : meeting.attendees,
    teamsLink: links.find((l) => /teams\.(microsoft|live)\.com/i.test(l)) || meeting.teamsLink,
    confidence: "high",
    extractionMethod: `${meeting.extractionMethod}+detail`
  };
}
function toCalendarMeeting$1(partial) {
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
    extractionMethod: partial.extractionMethod
  };
}
function manualVisibleScan$1(root, fallbackDate) {
  const candidates = Array.from(root.querySelectorAll("[aria-label], [role='button'], [role='gridcell']"));
  const out = [];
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
function extractOutlookCalendar(manualScan = false) {
  const warnings = [];
  const fallbackDate = todayIsoDate();
  const root = querySelectorFirst(document, OUTLOOK_SELECTORS.CALENDAR_ROOT) || document.body;
  const view = detectViewMode$1(root);
  let partials = [];
  const cards = querySelectorAllUnion(root, OUTLOOK_SELECTORS.EVENT_CARD);
  for (const card of cards) {
    if (!isElementVisible(card)) continue;
    const parsed = parseEventElement(card, fallbackDate);
    if (parsed) partials.push(parsed);
  }
  if (partials.length === 0 || manualScan) {
    warnings.push(
      manualScan ? "Manual visible-page scan mode active." : "Primary Outlook selectors found no events — running fallback scan."
    );
    partials.push(...manualVisibleScan$1(root, fallbackDate));
  }
  if (view === "week") {
    partials = assignWeekColumnDates(root, partials, warnings);
  }
  partials = uniqueBy(
    partials,
    (p) => `${p.title}|${p.date}|${p.startMinutes}|${p.endMinutes}`.toLowerCase()
  );
  const meetings = partials.slice(0, LIMITS.maxMeetings).map((p) => toCalendarMeeting$1(enrichFromDetailPane(p)));
  if (meetings.length === 0) {
    warnings.push(
      "No meetings extracted. Open Outlook Calendar day/week view and ensure events are visible."
    );
  }
  return { meetings, view, warnings };
}
function assignWeekColumnDates(root, partials, warnings) {
  const headers = querySelectorAllUnion(root, OUTLOOK_SELECTORS.DAY_HEADER);
  const dateByColumn = [];
  for (const h of headers) {
    const label = textOf(h);
    const d = parseDateFromText(label);
    if (d) dateByColumn.push(d);
  }
  if (dateByColumn.length === 0) {
    warnings.push("Week view detected but day headers could not be parsed.");
    return partials;
  }
  let idx = 0;
  return partials.map((p) => {
    if (p.date !== todayIsoDate() || parseDateFromText(p.title)) return p;
    const assigned = dateByColumn[idx % dateByColumn.length];
    idx++;
    return { ...p, date: assigned, confidence: p.confidence === "high" ? "medium" : "low" };
  });
}
const TEAMS_SELECTORS = {
  CALENDAR_ROOT: [
    '[data-tid="calendar-view"]',
    '[role="main"]',
    'div[aria-label*="Calendar"]',
    "#calendar-container",
    ".calendar-view"
  ],
  EVENT_CARD: [
    '[role="button"][aria-label*="-"]',
    // "Title - time"
    '[data-tid="calendar-event"]',
    'div[class*="eventBar"]',
    'div[class*="event-bar"]',
    'div[class*="CalendarEvent"]',
    'button[aria-label*="AM"]',
    'button[aria-label*="PM"]'
  ],
  DAY_HEADER: [
    '[role="columnheader"]',
    'div[data-tid="day-header"]',
    'th[scope="col"]'
  ],
  VIEW_INDICATOR: [
    '[aria-selected="true"][role="tab"]',
    'button[aria-pressed="true"]'
  ]
};
const TEAMS_VIEW_KEYWORDS = {
  day: /\bday\b|\btoday\b/i,
  week: /\bweek\b|\bwork week\b/i,
  month: /\bmonth\b/i
};
function detectViewMode(root) {
  const indicator = querySelectorFirst(root, TEAMS_SELECTORS.VIEW_INDICATOR);
  const label = textOf(indicator).toLowerCase();
  if (TEAMS_VIEW_KEYWORDS.day.test(label)) return "day";
  if (TEAMS_VIEW_KEYWORDS.week.test(label)) return "week";
  if (TEAMS_VIEW_KEYWORDS.month.test(label)) return "month";
  const headers = querySelectorAllUnion(root, TEAMS_SELECTORS.DAY_HEADER);
  if (headers.length >= 5) return "week";
  return "unknown";
}
function parseTeamsEvent(el, fallbackDate) {
  const aria = el.getAttribute("aria-label") || "";
  const visible = getVisibleText(el);
  const source = aria || visible;
  if (!source || source.length < 3) return null;
  const range = parseTimeRange(source);
  let title = source;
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
        extractionMethod: "teams-dash-format"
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
    extractionMethod: "teams-aria-label"
  };
}
function toCalendarMeeting(partial) {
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
    extractionMethod: partial.extractionMethod
  };
}
function manualVisibleScan(root, fallbackDate) {
  const out = [];
  for (const el of root.querySelectorAll("[aria-label], [role='button']")) {
    if (!isElementVisible(el)) continue;
    const parsed = parseTeamsEvent(el, fallbackDate);
    if (parsed) out.push(parsed);
  }
  return out;
}
function extractTeamsCalendar(manualScan = false) {
  const warnings = [];
  const fallbackDate = todayIsoDate();
  const root = querySelectorFirst(document, TEAMS_SELECTORS.CALENDAR_ROOT) || document.body;
  const view = detectViewMode(root);
  let partials = [];
  for (const card of querySelectorAllUnion(root, TEAMS_SELECTORS.EVENT_CARD)) {
    if (!isElementVisible(card)) continue;
    const parsed = parseTeamsEvent(card, fallbackDate);
    if (parsed) partials.push(parsed);
  }
  if (partials.length === 0 || manualScan) {
    warnings.push(
      manualScan ? "Manual visible-page scan mode active." : "Primary Teams selectors found no events — running fallback scan."
    );
    partials.push(...manualVisibleScan(root, fallbackDate));
  }
  partials = uniqueBy(
    partials,
    (p) => `${p.title}|${p.date}|${p.startMinutes}`.toLowerCase()
  );
  const meetings = partials.slice(0, LIMITS.maxMeetings).map(toCalendarMeeting);
  if (meetings.length === 0) {
    warnings.push(
      "No meetings extracted. Open Teams Calendar day/week view and ensure events are visible."
    );
  }
  return { meetings, view, warnings };
}
function detectCalendarSource(url = location.href) {
  if (isTeamsHost(url)) {
    if (hasCalendarUrlHint(url) || document.title.toLowerCase().includes("calendar") || document.querySelector('[aria-label*="Calendar"], [data-tid="calendar-view"]')) {
      return "teams";
    }
    return "teams";
  }
  if (isOutlookHost(url)) {
    if (hasCalendarUrlHint(url) || document.title.toLowerCase().includes("calendar")) {
      return "outlook";
    }
  }
  if (detectSourceFromUrl(url) !== "unknown" && hasCalendarUrlHint(url)) {
    return detectSourceFromUrl(url);
  }
  return "unknown";
}
function isCalendarPage(url = location.href) {
  if (isTeamsHost(url)) return true;
  if (isOutlookHost(url)) {
    return hasCalendarUrlHint(url) || document.title.toLowerCase().includes("calendar");
  }
  return detectCalendarSource(url) !== "unknown";
}
function dedupeMeetings(meetings) {
  return uniqueBy(
    meetings,
    (m) => `${m.title.toLowerCase()}|${m.date}|${m.startMinutes}|${m.endMinutes}`
  );
}
function computeOverallConfidence(meetings) {
  if (meetings.length === 0) return 0;
  const scores = { high: 90, medium: 60, low: 30 };
  const total = meetings.reduce((sum, m) => sum + scores[m.confidence], 0);
  return Math.round(total / meetings.length);
}
async function triggerLazyLoad(root = document) {
  const scrollables = [
    root.querySelector('[role="main"]'),
    root.querySelector(".customScrollBar"),
    document.scrollingElement
  ].filter(Boolean);
  for (const el of scrollables) {
    const original = el.scrollTop;
    el.scrollTop = Math.min(el.scrollHeight, original + 400);
    await new Promise((r) => setTimeout(r, 150));
    el.scrollTop = original;
  }
}
async function extractCalendar(options) {
  const manualScan = options?.manualScan ?? false;
  const lazyLoad = options?.lazyLoad ?? true;
  if (lazyLoad && !manualScan) {
    await triggerLazyLoad();
  }
  const source = detectCalendarSource();
  const warnings = [];
  if (source === "unknown") {
    const hint = isTeamsHost(location.href) && !document.querySelector('[data-tid="calendar-view"], [aria-label*="Calendar"]') ? "Open the Calendar view in Teams (left nav), then click Refresh." : "Active page is not recognized as Outlook or Teams Calendar. Navigate to a calendar view and retry.";
    return {
      meetings: [],
      source: "unknown",
      view: "unknown",
      extractedAt: (/* @__PURE__ */ new Date()).toISOString(),
      pageUrl: stripQuery(location.href),
      warnings: [hint],
      manualScan,
      overallConfidence: 0
    };
  }
  const extracted = source === "teams" ? extractTeamsCalendar(manualScan) : extractOutlookCalendar(manualScan);
  warnings.push(...extracted.warnings);
  const meetings = dedupeMeetings(extracted.meetings).sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.startMinutes - b.startMinutes;
  });
  return {
    meetings,
    source,
    view: extracted.view,
    extractedAt: (/* @__PURE__ */ new Date()).toISOString(),
    pageUrl: stripQuery(location.href),
    warnings,
    manualScan,
    overallConfidence: computeOverallConfidence(meetings)
  };
}
(function init() {
  if (window.__OCR_INSTALLED__) return;
  window.__OCR_INSTALLED__ = true;
  let lastSignature = "";
  let scanTimer = null;
  function resultSignature(result) {
    return [
      result.source,
      result.view,
      result.meetings.length,
      result.meetings.map((m) => m.id).join(",")
    ].join("|");
  }
  function sendToBackground(message) {
    try {
      chrome.runtime.sendMessage(message, () => void chrome.runtime.lastError);
    } catch {
    }
  }
  async function doScan(manualScan = false) {
    return extractCalendar({ manualScan, lazyLoad: !manualScan });
  }
  async function scheduleAutoScan() {
    if (!isCalendarPage()) {
      if (lastSignature) {
        lastSignature = "";
        sendToBackground({ type: MSG.CALENDAR_CLEARED });
      }
      return;
    }
    const result = await doScan(false);
    const sig = resultSignature(result);
    if (sig === lastSignature) return;
    lastSignature = sig;
    sendToBackground({ type: MSG.CALENDAR_CAPTURED, payload: result });
  }
  function debouncedScan() {
    if (scanTimer) clearTimeout(scanTimer);
    scanTimer = setTimeout(() => void scheduleAutoScan(), 500);
  }
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg?.type) return false;
    if (msg.type === MSG.SCAN_CALENDAR || msg.type === MSG.SCAN_VISIBLE) {
      const manual = msg.type === MSG.SCAN_VISIBLE || msg.manual === true;
      void doScan(manual).then((result) => {
        lastSignature = resultSignature(result);
        sendResponse({ ok: true, data: result });
      }).catch((err) => {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : String(err)
        });
      });
      return true;
    }
    return false;
  });
  if (isCalendarPage()) {
    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === "childList" || m.type === "characterData" || m.type === "attributes" && (m.attributeName === "aria-label" || m.attributeName === "aria-selected" || m.attributeName === "class")) {
          debouncedScan();
          break;
        }
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["aria-label", "aria-selected", "class"]
    });
    window.addEventListener("hashchange", debouncedScan);
    window.addEventListener("popstate", debouncedScan);
    debouncedScan();
    setTimeout(debouncedScan, 2e3);
  }
})();
//# sourceMappingURL=contentScript.ts-4YdBs1sq.js.map
