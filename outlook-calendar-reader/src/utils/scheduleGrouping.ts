import type {
  CalendarMeeting,
  EnrichedMeeting,
  FocusBlock,
  MeetingTimeStatus,
  ProductivitySummary,
  WeekSummary,
} from "../types/calendar";
import { nowMinutes, todayIsoDate } from "../content/utils/dateTime";
import { buildConflictMap, detectConflicts } from "./conflictDetection";

export function enrichMeetings(
  meetings: CalendarMeeting[],
  referenceDate = todayIsoDate()
): EnrichedMeeting[] {
  const todayMeetings = meetings
    .filter((m) => m.date === referenceDate)
    .sort((a, b) => a.startMinutes - b.startMinutes);

  const now = nowMinutes();
  let nextAssigned = false;
  const conflictMap = buildConflictMap(todayMeetings);

  return todayMeetings.map((m) => {
    let timeStatus: MeetingTimeStatus = "upcoming";
    if (now >= m.startMinutes && now < m.endMinutes) timeStatus = "current";
    else if (now >= m.endMinutes) timeStatus = "past";
    else if (!nextAssigned && now < m.startMinutes) {
      timeStatus = "next";
      nextAssigned = true;
    }

    const conflicts = conflictMap.get(m.id) || [];
    const missingAgenda = !m.description?.trim();
    const needsPreparation =
      missingAgenda && timeStatus !== "past" && m.endMinutes - m.startMinutes >= 30;

    return {
      ...m,
      timeStatus,
      hasConflict: conflicts.length > 0,
      conflictWith: conflicts,
      needsPreparation,
      missingAgenda,
    };
  });
}

export function computeFocusBlocks(
  meetings: CalendarMeeting[],
  date: string,
  workStart: number,
  workEnd: number,
  minBlockMinutes: number
): FocusBlock[] {
  const dayMeetings = meetings
    .filter((m) => m.date === date)
    .sort((a, b) => a.startMinutes - b.startMinutes);

  const blocks: FocusBlock[] = [];
  let cursor = workStart;

  for (const m of dayMeetings) {
    if (m.startMinutes - cursor >= minBlockMinutes) {
      blocks.push({
        date,
        startMinutes: cursor,
        endMinutes: m.startMinutes,
        durationMinutes: m.startMinutes - cursor,
        label: "Focus block",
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
      label: "Focus block",
    });
  }

  return blocks;
}

export function buildProductivitySummary(
  meetings: CalendarMeeting[],
  options: {
    date?: string;
    workStart?: number;
    workEnd?: number;
    minFocusBlockMinutes?: number;
  } = {}
): ProductivitySummary {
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

  const reminders: string[] = [];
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
    totalMeetingHours: Math.round((totalMeetingMinutes / 60) * 10) / 10,
    availableFocusMinutes: focusBlocks.reduce((s, b) => s + b.durationMinutes, 0),
    firstMeeting: enriched[0],
    lastMeeting: enriched[enriched.length - 1],
    meetingsNeedingPrep: needsPrep,
    conflicts,
    suggestedReminders: reminders,
  };
}

export function groupMeetingsByDay(
  meetings: CalendarMeeting[],
  weekDates: string[]
): Map<string, CalendarMeeting[]> {
  const map = new Map<string, CalendarMeeting[]>();
  for (const d of weekDates) map.set(d, []);
  for (const m of meetings) {
    if (!map.has(m.date)) map.set(m.date, []);
    map.get(m.date)!.push(m);
  }
  for (const [, list] of map) {
    list.sort((a, b) => a.startMinutes - b.startMinutes);
  }
  return map;
}

export function findRecurringCandidates(meetings: CalendarMeeting[]): string[] {
  const byTitle = new Map<string, number>();
  for (const m of meetings) {
    const key = m.title.toLowerCase().trim();
    byTitle.set(key, (byTitle.get(key) || 0) + 1);
  }
  return [...byTitle.entries()]
    .filter(([, count]) => count >= 2)
    .map(([title]) => title);
}

export function buildWeekSummary(
  meetings: CalendarMeeting[],
  weekStartIso: string,
  options: {
    workStart?: number;
    workEnd?: number;
    minFocusBlockMinutes?: number;
    heavyDayThresholdHours?: number;
  } = {}
): WeekSummary {
  const workStart = options.workStart ?? 8 * 60;
  const workEnd = options.workEnd ?? 18 * 60;
  const minFocus = options.minFocusBlockMinutes ?? 30;
  const heavyThreshold = (options.heavyDayThresholdHours ?? 4) * 60;

  const start = new Date(`${weekStartIso}T12:00:00`);
  const weekDates: string[] = [];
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
    const totalMinutes = dayMeetings.reduce(
      (s, m) => s + (m.endMinutes - m.startMinutes),
      0
    );
    const focusBlocks = computeFocusBlocks(meetings, date, workStart, workEnd, minFocus);

    return {
      date,
      dayLabel: new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric",
      }),
      meetings: enriched,
      totalMeetings: dayMeetings.length,
      totalMeetingMinutes: totalMinutes,
      focusBlocks,
      isHeavyDay: totalMinutes >= heavyThreshold,
      recurringCandidates: recurring.filter((title) =>
        dayMeetings.some((m) => m.title.toLowerCase() === title)
      ),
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
    totalMeetingHours: Math.round((totalMinutes / 60) * 10) / 10,
    heaviestDay: heaviest?.isHeavyDay ? heaviest.date : undefined,
    totalFocusMinutes: days.reduce(
      (s, d) => s + d.focusBlocks.reduce((fs, b) => fs + b.durationMinutes, 0),
      0
    ),
    recurringCandidates: recurring,
  };
}