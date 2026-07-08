import { j as jsxRuntimeExports, s as sendMessage, r as reactExports, c as client, R as React } from "./sidepanel-BnHKcJhd.js";
import { n as nowMinutes, t as todayIsoDate, m as minutesToTimeLabel, g as getWeekStart, b as addDays, c as toIsoDate } from "./dateTime-B1uBkytO.js";
import { M as MSG } from "./messages-BHZx8eeC.js";
import "./constants-DINgXmfB.js";
const AI_ACTIONS = [
  { id: "summarize_day", label: "Summarize my day" },
  { id: "summarize_week", label: "Summarize my week" },
  { id: "prepare_next_meeting", label: "Prepare for next meeting" },
  { id: "draft_follow_up", label: "Draft follow-up" },
  { id: "identify_conflicts", label: "Identify conflicts" },
  { id: "suggest_focus_blocks", label: "Suggest focus blocks" },
  { id: "convert_to_gitlab_task", label: "Convert to GitLab task" }
];
function AiAssistant({ loading, result, onAction }) {
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "panel-section ai-panel", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { className: "panel-section__title", children: "AI Assistant" }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "ai-panel__note", children: "AI uses only extracted meeting data. Nothing is sent until you click an action." }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "ai-actions", children: AI_ACTIONS.map((a) => /* @__PURE__ */ jsxRuntimeExports.jsx(
      "button",
      {
        type: "button",
        className: "btn btn--secondary btn--sm",
        disabled: loading,
        onClick: () => onAction(a.id),
        children: a.label
      },
      a.id
    )) }),
    loading && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "ai-panel__loading", children: "Generating…" }),
    result && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "ai-result", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("h3", { children: result.action.replace(/_/g, " ") }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("pre", { children: result.content })
    ] })
  ] });
}
function buildConflictMap(meetings) {
  const map = /* @__PURE__ */ new Map();
  for (let i = 0; i < meetings.length; i++) {
    for (let j = i + 1; j < meetings.length; j++) {
      const a = meetings[i];
      const b = meetings[j];
      if (a.date !== b.date) continue;
      if (a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes) {
        if (!map.has(a.id)) map.set(a.id, []);
        if (!map.has(b.id)) map.set(b.id, []);
        map.get(a.id).push(b.title);
        map.get(b.id).push(a.title);
      }
    }
  }
  return map;
}
function detectConflicts(meetings) {
  const groups = [];
  const seen = /* @__PURE__ */ new Set();
  for (let i = 0; i < meetings.length; i++) {
    for (let j = i + 1; j < meetings.length; j++) {
      const a = meetings[i];
      const b = meetings[j];
      if (a.date !== b.date) continue;
      if (a.startMinutes >= b.endMinutes || b.startMinutes >= a.endMinutes) continue;
      const key = [a.id, b.id].sort().join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      const overlapStart = Math.max(a.startMinutes, b.startMinutes);
      const overlapEnd = Math.min(a.endMinutes, b.endMinutes);
      groups.push({
        meetingIds: [a.id, b.id],
        titles: [a.title, b.title],
        overlapMinutes: Math.max(0, overlapEnd - overlapStart)
      });
    }
  }
  return groups;
}
function enrichMeetings(meetings, referenceDate = todayIsoDate()) {
  const todayMeetings = meetings.filter((m) => m.date === referenceDate).sort((a, b) => a.startMinutes - b.startMinutes);
  const now = nowMinutes();
  let nextAssigned = false;
  const conflictMap = buildConflictMap(todayMeetings);
  return todayMeetings.map((m) => {
    let timeStatus = "upcoming";
    if (now >= m.startMinutes && now < m.endMinutes) timeStatus = "current";
    else if (now >= m.endMinutes) timeStatus = "past";
    else if (!nextAssigned && now < m.startMinutes) {
      timeStatus = "next";
      nextAssigned = true;
    }
    const conflicts = conflictMap.get(m.id) || [];
    const missingAgenda = !m.description?.trim();
    const needsPreparation = missingAgenda && timeStatus !== "past" && m.endMinutes - m.startMinutes >= 30;
    return {
      ...m,
      timeStatus,
      hasConflict: conflicts.length > 0,
      conflictWith: conflicts,
      needsPreparation,
      missingAgenda
    };
  });
}
function computeFocusBlocks(meetings, date, workStart, workEnd, minBlockMinutes) {
  const dayMeetings = meetings.filter((m) => m.date === date).sort((a, b) => a.startMinutes - b.startMinutes);
  const blocks = [];
  let cursor = workStart;
  for (const m of dayMeetings) {
    if (m.startMinutes - cursor >= minBlockMinutes) {
      blocks.push({
        date,
        startMinutes: cursor,
        endMinutes: m.startMinutes,
        durationMinutes: m.startMinutes - cursor,
        label: "Focus block"
      });
    }
    cursor = Math.max(cursor, m.endMinutes);
  }
  if (workEnd - cursor >= minBlockMinutes) {
    blocks.push({
      date,
      startMinutes: cursor,
      endMinutes: workEnd,
      durationMinutes: workEnd - cursor,
      label: "Focus block"
    });
  }
  return blocks;
}
function buildProductivitySummary(meetings, options = {}) {
  const date = options.date ?? todayIsoDate();
  const workStart = options.workStart ?? 8 * 60;
  const workEnd = options.workEnd ?? 18 * 60;
  const minFocus = options.minFocusBlockMinutes ?? 30;
  const enriched = enrichMeetings(meetings, date);
  const totalMeetingMinutes = enriched.reduce(
    (sum, m) => sum + (m.endMinutes - m.startMinutes),
    0
  );
  const focusBlocks = computeFocusBlocks(meetings, date, workStart, workEnd, minFocus);
  const conflicts = detectConflicts(enriched);
  const needsPrep = enriched.filter((m) => m.needsPreparation);
  const reminders = [];
  const next = enriched.find((m) => m.timeStatus === "next" || m.timeStatus === "current");
  if (next?.missingAgenda) {
    reminders.push(`Review agenda for "${next.title}" before it starts.`);
  }
  if (conflicts.length) {
    reminders.push(`${conflicts.length} scheduling conflict(s) detected today.`);
  }
  if (focusBlocks.length === 0 && enriched.length >= 4) {
    reminders.push("Heavy meeting day — consider blocking recovery time.");
  }
  return {
    date,
    totalMeetings: enriched.length,
    totalMeetingHours: Math.round(totalMeetingMinutes / 60 * 10) / 10,
    availableFocusMinutes: focusBlocks.reduce((s, b) => s + b.durationMinutes, 0),
    firstMeeting: enriched[0],
    lastMeeting: enriched[enriched.length - 1],
    meetingsNeedingPrep: needsPrep,
    conflicts,
    suggestedReminders: reminders
  };
}
function groupMeetingsByDay(meetings, weekDates) {
  const map = /* @__PURE__ */ new Map();
  for (const d of weekDates) map.set(d, []);
  for (const m of meetings) {
    if (!map.has(m.date)) map.set(m.date, []);
    map.get(m.date).push(m);
  }
  for (const [, list] of map) {
    list.sort((a, b) => a.startMinutes - b.startMinutes);
  }
  return map;
}
function findRecurringCandidates(meetings) {
  const byTitle = /* @__PURE__ */ new Map();
  for (const m of meetings) {
    const key = m.title.toLowerCase().trim();
    byTitle.set(key, (byTitle.get(key) || 0) + 1);
  }
  return [...byTitle.entries()].filter(([, count]) => count >= 2).map(([title]) => title);
}
function buildWeekSummary(meetings, weekStartIso, options = {}) {
  const workStart = options.workStart ?? 8 * 60;
  const workEnd = options.workEnd ?? 18 * 60;
  const minFocus = options.minFocusBlockMinutes ?? 30;
  const heavyThreshold = (options.heavyDayThresholdHours ?? 4) * 60;
  const start = /* @__PURE__ */ new Date(`${weekStartIso}T12:00:00`);
  const weekDates = [];
  for (let i = 0; i < 7; i++) {
    const day = new Date(start);
    day.setDate(start.getDate() + i);
    weekDates.push(day.toISOString().slice(0, 10));
  }
  const grouped = groupMeetingsByDay(meetings, weekDates);
  const recurring = findRecurringCandidates(meetings);
  const days = weekDates.map((date) => {
    const dayMeetings = grouped.get(date) || [];
    const enriched = enrichMeetings(meetings, date);
    const totalMinutes2 = dayMeetings.reduce(
      (s, m) => s + (m.endMinutes - m.startMinutes),
      0
    );
    const focusBlocks = computeFocusBlocks(meetings, date, workStart, workEnd, minFocus);
    return {
      date,
      dayLabel: (/* @__PURE__ */ new Date(`${date}T12:00:00`)).toLocaleDateString(void 0, {
        weekday: "short",
        month: "short",
        day: "numeric"
      }),
      meetings: enriched,
      totalMeetings: dayMeetings.length,
      totalMeetingMinutes: totalMinutes2,
      focusBlocks,
      isHeavyDay: totalMinutes2 >= heavyThreshold,
      recurringCandidates: recurring.filter(
        (title) => dayMeetings.some((m) => m.title.toLowerCase() === title)
      )
    };
  });
  const totalMeetings = meetings.filter((m) => weekDates.includes(m.date)).length;
  const totalMinutes = days.reduce((s, d) => s + d.totalMeetingMinutes, 0);
  const heaviest = [...days].sort((a, b) => b.totalMeetingMinutes - a.totalMeetingMinutes)[0];
  return {
    weekStart: weekDates[0],
    weekEnd: weekDates[6],
    days,
    totalMeetings,
    totalMeetingHours: Math.round(totalMinutes / 60 * 10) / 10,
    heaviestDay: heaviest?.isHeavyDay ? heaviest.date : void 0,
    totalFocusMinutes: days.reduce(
      (s, d) => s + d.focusBlocks.reduce((fs, b) => fs + b.durationMinutes, 0),
      0
    ),
    recurringCandidates: recurring
  };
}
const STATUS_CLASS = {
  current: "meeting-card--current",
  next: "meeting-card--next",
  past: "meeting-card--past",
  upcoming: ""
};
function MeetingCard({ meeting }) {
  const openMeeting = () => {
    const url = meeting.teamsLink || meeting.url;
    if (url) void sendMessage({ type: MSG.OPEN_MEETING_URL, payload: { url } });
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs(
    "article",
    {
      className: `meeting-card ${STATUS_CLASS[meeting.timeStatus] || ""} ${meeting.hasConflict ? "meeting-card--conflict" : ""} ${meeting.missingAgenda ? "meeting-card--no-agenda" : ""}`,
      children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "meeting-card__header", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("h3", { className: "meeting-card__title", children: meeting.title }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: `confidence confidence--${meeting.confidence}`, children: meeting.confidence })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "meeting-card__time", children: [
          meeting.startTime,
          " – ",
          meeting.endTime,
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "meeting-card__status", children: meeting.timeStatus })
        ] }),
        meeting.organizer && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "meeting-card__meta", children: [
          "Organizer: ",
          meeting.organizer
        ] }),
        meeting.location && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "meeting-card__meta", children: [
          "Location: ",
          meeting.location
        ] }),
        meeting.attendees && meeting.attendees.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "meeting-card__meta", children: [
          "Attendees: ",
          meeting.attendees.slice(0, 5).join(", "),
          meeting.attendees.length > 5 ? "…" : ""
        ] }),
        meeting.description && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "meeting-card__desc", children: meeting.description.slice(0, 160) }),
        meeting.missingAgenda && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "meeting-card__warn", children: "No agenda captured" }),
        meeting.hasConflict && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "meeting-card__warn", children: [
          "Overlaps with: ",
          meeting.conflictWith.join(", ")
        ] }),
        (meeting.teamsLink || meeting.url) && /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "btn btn--ghost btn--sm", onClick: openMeeting, children: [
          "Open in ",
          meeting.source === "teams" ? "Teams" : "Outlook"
        ] })
      ]
    }
  );
}
function FocusBlockCard({
  startMinutes,
  endMinutes,
  durationMinutes
}) {
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "focus-block", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "focus-block__label", children: "Free focus slot" }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
      minutesToTimeLabel(startMinutes),
      " – ",
      minutesToTimeLabel(endMinutes),
      " (",
      Math.round(durationMinutes / 60 * 10) / 10,
      "h)"
    ] })
  ] });
}
function DailyView({
  meetings,
  summary,
  allMeetings,
  workStart,
  workEnd,
  minFocus
}) {
  const focusBlocks = computeFocusBlocks(
    allMeetings,
    summary.date,
    workStart,
    workEnd,
    minFocus
  );
  if (meetings.length === 0) {
    return /* @__PURE__ */ jsxRuntimeExports.jsx("section", { className: "panel-section", children: /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "empty-state", children: "No meetings found for today in the extracted data." }) });
  }
  const items = [];
  let focusIdx = 0;
  for (const m of meetings) {
    while (focusIdx < focusBlocks.length && focusBlocks[focusIdx].endMinutes <= m.startMinutes) {
      items.push({ type: "focus", data: focusBlocks[focusIdx] });
      focusIdx++;
    }
    items.push({ type: "meeting", data: m });
  }
  while (focusIdx < focusBlocks.length) {
    items.push({ type: "focus", data: focusBlocks[focusIdx] });
    focusIdx++;
  }
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "panel-section", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { className: "panel-section__title", children: "Today's Schedule" }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "timeline", children: items.map(
      (item, i) => item.type === "meeting" ? /* @__PURE__ */ jsxRuntimeExports.jsx(MeetingCard, { meeting: item.data }, item.data.id) : /* @__PURE__ */ jsxRuntimeExports.jsx(FocusBlockCard, { ...item.data }, `focus-${i}`)
    ) })
  ] });
}
function ExtractionStatus({ extraction, tabInfo, loading, error }) {
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "extraction-status", children: [
    loading && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge badge--info", children: "Scanning…" }),
    error && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge badge--error", children: error }),
    extraction && /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge", children: extraction.source }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "badge", children: [
        extraction.view,
        " view"
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "badge", children: [
        extraction.meetings.length,
        " meetings · ",
        extraction.overallConfidence,
        "% confidence"
      ] }),
      extraction.manualScan && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge badge--warn", children: "Manual scan" })
    ] }),
    tabInfo && !tabInfo.isCalendarPage && /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "badge badge--warn", children: tabInfo.source === "teams" ? "Open Calendar in Teams (left nav), then Refresh" : "Active tab is not a calendar page — open Outlook/Teams Calendar or enable mock data" }),
    extraction?.warnings.map((w) => /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "extraction-warning", children: w }, w))
  ] });
}
function ProductivitySummaryPanel({ summary }) {
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "panel-section summary-panel", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { className: "panel-section__title", children: "Productivity Summary" }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "summary-grid", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "summary-stat", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "summary-stat__value", children: summary.totalMeetings }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "summary-stat__label", children: "Meetings today" })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "summary-stat", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "summary-stat__value", children: [
          summary.totalMeetingHours,
          "h"
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "summary-stat__label", children: "Meeting hours" })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "summary-stat", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "summary-stat__value", children: [
          Math.round(summary.availableFocusMinutes / 60 * 10) / 10,
          "h"
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "summary-stat__label", children: "Focus time" })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "summary-stat", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "summary-stat__value", children: summary.conflicts.length }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "summary-stat__label", children: "Conflicts" })
      ] })
    ] }),
    summary.firstMeeting && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "summary-line", children: [
      "First: ",
      summary.firstMeeting.startTime,
      " — ",
      summary.firstMeeting.title
    ] }),
    summary.lastMeeting && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "summary-line", children: [
      "Last: ",
      summary.lastMeeting.endTime,
      " — ",
      summary.lastMeeting.title
    ] }),
    summary.meetingsNeedingPrep.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "summary-line warn", children: [
      summary.meetingsNeedingPrep.length,
      " meeting(s) may need preparation"
    ] }),
    summary.suggestedReminders.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsx("ul", { className: "summary-reminders", children: summary.suggestedReminders.map((r) => /* @__PURE__ */ jsxRuntimeExports.jsx("li", { children: r }, r)) })
  ] });
}
function ConflictWarnings({
  conflicts
}) {
  if (!conflicts.length) return null;
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "panel-section conflict-panel", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { className: "panel-section__title", children: "Conflict Warnings" }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("ul", { children: conflicts.map((c) => /* @__PURE__ */ jsxRuntimeExports.jsxs("li", { className: "conflict-item", children: [
      c.titles.join(" ↔ "),
      " — ",
      c.overlapMinutes,
      " min overlap"
    ] }, c.meetingIds.join("-"))) })
  ] });
}
function SettingsPage({ settings, onSave, onClose }) {
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "panel-section settings-page", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "settings-page__header", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Settings" }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", className: "btn btn--ghost btn--sm", onClick: onClose, children: "Back" })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("fieldset", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("legend", { children: "AI (optional)" }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
        "API Key",
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "input",
          {
            type: "password",
            defaultValue: settings.ai.apiKey,
            placeholder: "sk-…",
            onBlur: (e) => void onSave({ ai: { apiKey: e.target.value } })
          }
        )
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
        "Model",
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "input",
          {
            type: "text",
            defaultValue: settings.ai.model,
            onBlur: (e) => void onSave({ ai: { model: e.target.value } })
          }
        )
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
        "Base URL",
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "input",
          {
            type: "url",
            defaultValue: settings.ai.baseUrl,
            onBlur: (e) => void onSave({ ai: { baseUrl: e.target.value } })
          }
        )
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "checkbox", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "input",
          {
            type: "checkbox",
            defaultChecked: settings.ai.enabled,
            onChange: (e) => void onSave({ ai: { enabled: e.target.checked } })
          }
        ),
        "Enable AI actions"
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("fieldset", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("legend", { children: "Privacy" }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "checkbox", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "input",
          {
            type: "checkbox",
            defaultChecked: settings.privacy.enableCache,
            onChange: (e) => void onSave({ privacy: { enableCache: e.target.checked } })
          }
        ),
        "Persist extracted calendar in local storage"
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "checkbox", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "input",
          {
            type: "checkbox",
            defaultChecked: settings.privacy.maskDescriptionsInLogs,
            onChange: (e) => void onSave({ privacy: { maskDescriptionsInLogs: e.target.checked } })
          }
        ),
        "Mask descriptions in console logs"
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("fieldset", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("legend", { children: "Schedule" }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
        "Work day start (hour, 0–23)",
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "input",
          {
            type: "number",
            min: 0,
            max: 23,
            defaultValue: Math.floor(settings.schedule.workDayStartMinutes / 60),
            onBlur: (e) => void onSave({
              schedule: {
                workDayStartMinutes: parseInt(e.target.value, 10) * 60
              }
            })
          }
        )
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
        "Work day end (hour)",
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "input",
          {
            type: "number",
            min: 1,
            max: 24,
            defaultValue: Math.floor(settings.schedule.workDayEndMinutes / 60),
            onBlur: (e) => void onSave({
              schedule: {
                workDayEndMinutes: parseInt(e.target.value, 10) * 60
              }
            })
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("fieldset", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("legend", { children: "Developer" }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "checkbox", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "input",
          {
            type: "checkbox",
            defaultChecked: settings.preferences.useMockData,
            onChange: (e) => void onSave({ preferences: { useMockData: e.target.checked } })
          }
        ),
        "Use mock data (test UI without Outlook/Teams)"
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "settings-note", children: "Calendar data is extracted from the active tab DOM only. Microsoft Graph API integration may be added in a future release for richer, stable access." })
  ] });
}
function WeeklyView({ week }) {
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "panel-section", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("h2", { className: "panel-section__title", children: [
      "Week ",
      week.weekStart,
      " — ",
      week.weekEnd
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "week-stats", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
        week.totalMeetings,
        " meetings"
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
        week.totalMeetingHours,
        "h total"
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
        Math.round(week.totalFocusMinutes / 60 * 10) / 10,
        "h focus"
      ] }),
      week.heaviestDay && /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: "warn", children: [
        "Heavy day: ",
        week.heaviestDay
      ] })
    ] }),
    week.recurringCandidates.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "recurring-hint", children: [
      "Recurring candidates: ",
      week.recurringCandidates.join(", ")
    ] }),
    week.days.map((day) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: `week-day ${day.isHeavyDay ? "week-day--heavy" : ""}`, children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "week-day__header", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("h3", { children: day.dayLabel }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
          day.totalMeetings,
          " mtgs ·",
          " ",
          Math.round(day.totalMeetingMinutes / 60 * 10) / 10,
          "h"
        ] })
      ] }),
      day.focusBlocks.length > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "week-day__focus", children: [
        "Focus:",
        " ",
        day.focusBlocks.map(
          (b) => `${minutesToTimeLabel(b.startMinutes)}-${minutesToTimeLabel(b.endMinutes)}`
        ).join(", ")
      ] }),
      day.meetings.length === 0 ? /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "week-day__empty", children: "No meetings" }) : day.meetings.map((m) => /* @__PURE__ */ jsxRuntimeExports.jsx(MeetingCard, { meeting: m }, m.id))
    ] }, day.date))
  ] });
}
function getMockMeetings(baseDate = todayIsoDate()) {
  const d = baseDate;
  const weekStart = getWeekStart(/* @__PURE__ */ new Date(`${d}T12:00:00`));
  const mk = (title, dayOffset, startH, startM, durationMin, extras = {}) => {
    const day = addDays(weekStart, dayOffset);
    const date = toIsoDate(day.getFullYear(), day.getMonth(), day.getDate());
    const startMinutes = startH * 60 + startM;
    const endMinutes = startMinutes + durationMin;
    return {
      id: `mock-${title}-${date}-${startMinutes}`,
      title,
      date,
      startTime: minutesToTimeLabel(startMinutes),
      endTime: minutesToTimeLabel(endMinutes),
      startMinutes,
      endMinutes,
      source: "outlook",
      confidence: "high",
      extractionMethod: "mock-data",
      ...extras
    };
  };
  const todayOffset = Math.floor(
    ((/* @__PURE__ */ new Date(`${d}T12:00:00`)).getTime() - weekStart.getTime()) / 864e5
  );
  return [
    mk("Daily Standup", todayOffset, 9, 0, 30, {
      organizer: "Alex Chen",
      attendees: ["Alex Chen", "You", "Team"],
      teamsLink: "https://teams.microsoft.com/l/meetup-join/mock-standup",
      description: "Quick sync on blockers."
    }),
    mk("1:1 with Manager", todayOffset, 10, 0, 30, {
      organizer: "Jordan Lee",
      location: "Teams"
    }),
    mk("Architecture Review", todayOffset, 11, 0, 60, {
      organizer: "Sam Patel",
      description: "Review calendar extension DOM extraction approach.",
      location: "Conference Room B"
    }),
    mk("Overlapping Sync", todayOffset, 14, 0, 45, { organizer: "Chris" }),
    mk("Conflicting Call", todayOffset, 14, 15, 30, { organizer: "Dana" }),
    mk("Focus: Deep Work", todayOffset, 15, 30, 90, {
      description: "Blocked on calendar — personal block."
    }),
    mk("Weekly Planning", 0, 13, 0, 60, {
      organizer: "Alex Chen",
      description: "Plan sprint goals."
    }),
    mk("Weekly Planning", 2, 13, 0, 60, {
      organizer: "Alex Chen",
      description: "Plan sprint goals."
    }),
    mk("Weekly Planning", 4, 13, 0, 60, { organizer: "Alex Chen" }),
    mk("Customer Demo", todayOffset + 1, 10, 0, 90, {
      organizer: "Sales Team",
      teamsLink: "https://teams.microsoft.com/l/meetup-join/mock-demo"
    })
  ].map((m) => ({
    ...m,
    url: "https://outlook.office.com/calendar/view/week"
  }));
}
const MOCK_EXTRACTION_META = {
  source: "outlook",
  view: "week",
  pageUrl: "https://outlook.office.com/calendar/view/week",
  warnings: ["Using mock data — disable in Settings to scan live pages."],
  manualScan: false,
  overallConfidence: 95
};
function useCalendar() {
  const [extraction, setExtraction] = reactExports.useState(null);
  const [settings, setSettingsState] = reactExports.useState(null);
  const [tabInfo, setTabInfo] = reactExports.useState(null);
  const [loading, setLoading] = reactExports.useState(false);
  const [error, setError] = reactExports.useState(null);
  const [aiResult, setAiResult] = reactExports.useState(null);
  const [aiLoading, setAiLoading] = reactExports.useState(false);
  const [viewMode, setViewMode] = reactExports.useState("daily");
  const [search, setSearch] = reactExports.useState("");
  const loadSettings = reactExports.useCallback(async () => {
    const s = await sendMessage({ type: MSG.GET_SETTINGS });
    setSettingsState(s);
    setViewMode(s.preferences.defaultView);
  }, []);
  const loadTabInfo = reactExports.useCallback(async () => {
    const info = await sendMessage({ type: MSG.GET_ACTIVE_TAB_INFO });
    setTabInfo(info);
  }, []);
  const applyMockIfEnabled = reactExports.useCallback(
    (s) => {
      if (!s?.preferences.useMockData) return null;
      return {
        ...MOCK_EXTRACTION_META,
        meetings: getMockMeetings(),
        extractedAt: (/* @__PURE__ */ new Date()).toISOString()
      };
    },
    []
  );
  const refresh = reactExports.useCallback(
    async (manual = false) => {
      setLoading(true);
      setError(null);
      try {
        const s = settings ?? await sendMessage({ type: MSG.GET_SETTINGS });
        if (s.preferences.useMockData) {
          setExtraction(applyMockIfEnabled(s));
          return;
        }
        const result = await sendMessage({
          type: manual ? MSG.SCAN_VISIBLE : MSG.SCAN_CALENDAR,
          manual
        });
        setExtraction(result);
      } catch (e) {
        const mock = applyMockIfEnabled(settings);
        if (mock && settings?.preferences.useMockData) {
          setExtraction(mock);
        } else {
          setError(e instanceof Error ? e.message : String(e));
        }
      } finally {
        setLoading(false);
        void loadTabInfo();
      }
    },
    [settings, applyMockIfEnabled, loadTabInfo]
  );
  reactExports.useEffect(() => {
    void loadSettings();
    void loadTabInfo();
    void sendMessage({ type: MSG.GET_LAST_EXTRACTION }).then(
      (cached) => {
        if (cached) setExtraction(cached);
      }
    );
  }, [loadSettings, loadTabInfo]);
  reactExports.useEffect(() => {
    if (settings?.preferences.useMockData && !extraction) {
      setExtraction(applyMockIfEnabled(settings));
    }
  }, [settings, extraction, applyMockIfEnabled]);
  const meetings = extraction?.meetings ?? [];
  const today = todayIsoDate();
  const filteredMeetings = reactExports.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return meetings;
    return meetings.filter(
      (m) => m.title.toLowerCase().includes(q) || m.organizer?.toLowerCase().includes(q) || m.location?.toLowerCase().includes(q)
    );
  }, [meetings, search]);
  const dailyMeetings = reactExports.useMemo(
    () => enrichMeetings(filteredMeetings, today),
    [filteredMeetings, today]
  );
  const summary = reactExports.useMemo(
    () => buildProductivitySummary(filteredMeetings, {
      date: today,
      workStart: settings?.schedule.workDayStartMinutes,
      workEnd: settings?.schedule.workDayEndMinutes,
      minFocusBlockMinutes: settings?.schedule.minFocusBlockMinutes
    }),
    [filteredMeetings, today, settings]
  );
  const weekSummary = reactExports.useMemo(() => {
    const weekStart = getWeekStart().toISOString().slice(0, 10);
    return buildWeekSummary(filteredMeetings, weekStart, {
      workStart: settings?.schedule.workDayStartMinutes,
      workEnd: settings?.schedule.workDayEndMinutes,
      minFocusBlockMinutes: settings?.schedule.minFocusBlockMinutes
    });
  }, [filteredMeetings, settings]);
  const runAiAction = reactExports.useCallback(
    async (action, targetMeetingId) => {
      setAiLoading(true);
      setError(null);
      try {
        const res = await sendMessage({
          type: MSG.AI_ACTION,
          payload: {
            action,
            meetings: filteredMeetings,
            summary,
            weekSummary,
            targetMeetingId
          }
        });
        setAiResult(res);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setAiLoading(false);
      }
    },
    [filteredMeetings, summary, weekSummary]
  );
  const saveSettings = reactExports.useCallback(async (partial) => {
    const updated = await sendMessage({
      type: MSG.SET_SETTINGS,
      payload: partial
    });
    setSettingsState(updated);
    return updated;
  }, []);
  return {
    extraction,
    settings,
    tabInfo,
    loading,
    error,
    aiResult,
    aiLoading,
    viewMode,
    setViewMode,
    search,
    setSearch,
    dailyMeetings,
    summary,
    weekSummary,
    refresh,
    runAiAction,
    saveSettings,
    loadSettings
  };
}
function App() {
  const {
    extraction,
    settings,
    tabInfo,
    loading,
    error,
    aiResult,
    aiLoading,
    viewMode,
    setViewMode,
    search,
    setSearch,
    dailyMeetings,
    summary,
    weekSummary,
    refresh,
    runAiAction,
    saveSettings
  } = useCalendar();
  const [showSettings, setShowSettings] = reactExports.useState(false);
  if (!settings) {
    return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "app loading", children: "Loading…" });
  }
  if (showSettings) {
    return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "app", children: /* @__PURE__ */ jsxRuntimeExports.jsx(
      SettingsPage,
      {
        settings,
        onSave: saveSettings,
        onClose: () => setShowSettings(false)
      }
    ) });
  }
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "app", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "app-header", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { children: "Calendar Reader" }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "app-header__actions", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "button",
          {
            type: "button",
            className: "btn btn--primary btn--sm",
            disabled: loading,
            onClick: () => void refresh(false),
            children: "Refresh"
          }
        ),
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "button",
          {
            type: "button",
            className: "btn btn--secondary btn--sm",
            disabled: loading,
            onClick: () => void refresh(true),
            title: "Fallback manual scan of visible page",
            children: "Scan visible"
          }
        ),
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "button",
          {
            type: "button",
            className: "btn btn--ghost btn--sm",
            onClick: () => setShowSettings(true),
            children: "Settings"
          }
        )
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx(
      ExtractionStatus,
      {
        extraction,
        tabInfo,
        loading,
        error
      }
    ),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "toolbar", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "view-toggle", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "button",
          {
            type: "button",
            className: viewMode === "daily" ? "active" : "",
            onClick: () => setViewMode("daily"),
            children: "Daily"
          }
        ),
        /* @__PURE__ */ jsxRuntimeExports.jsx(
          "button",
          {
            type: "button",
            className: viewMode === "weekly" ? "active" : "",
            onClick: () => setViewMode("weekly"),
            children: "Weekly"
          }
        )
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx(
        "input",
        {
          type: "search",
          className: "search-input",
          placeholder: "Filter meetings…",
          value: search,
          onChange: (e) => setSearch(e.target.value)
        }
      )
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx(ProductivitySummaryPanel, { summary }),
    /* @__PURE__ */ jsxRuntimeExports.jsx(ConflictWarnings, { conflicts: summary.conflicts }),
    viewMode === "daily" ? /* @__PURE__ */ jsxRuntimeExports.jsx(
      DailyView,
      {
        meetings: dailyMeetings,
        summary,
        allMeetings: extraction?.meetings ?? [],
        workStart: settings.schedule.workDayStartMinutes,
        workEnd: settings.schedule.workDayEndMinutes,
        minFocus: settings.schedule.minFocusBlockMinutes
      }
    ) : /* @__PURE__ */ jsxRuntimeExports.jsx(WeeklyView, { week: weekSummary }),
    /* @__PURE__ */ jsxRuntimeExports.jsx(
      AiAssistant,
      {
        loading: aiLoading,
        result: aiResult,
        onAction: (action) => void runAiAction(action)
      }
    )
  ] });
}
client.createRoot(document.getElementById("root")).render(
  /* @__PURE__ */ jsxRuntimeExports.jsx(React.StrictMode, { children: /* @__PURE__ */ jsxRuntimeExports.jsx(App, {}) })
);
//# sourceMappingURL=index.html-DmaIveyu.js.map
