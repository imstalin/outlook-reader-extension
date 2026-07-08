import type { CalendarMeeting } from "../types/calendar";
import {
  addDays,
  getWeekStart,
  minutesToTimeLabel,
  todayIsoDate,
  toIsoDate,
} from "../content/utils/dateTime";

/** Sample meetings for local UI testing without Outlook/Teams open. */
export function getMockMeetings(baseDate = todayIsoDate()): CalendarMeeting[] {
  const d = baseDate;
  const weekStart = getWeekStart(new Date(`${d}T12:00:00`));

  const mk = (
    title: string,
    dayOffset: number,
    startH: number,
    startM: number,
    durationMin: number,
    extras: Partial<CalendarMeeting> = {}
  ): CalendarMeeting => {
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
      ...extras,
    };
  };

  const todayOffset = Math.floor(
    (new Date(`${d}T12:00:00`).getTime() - weekStart.getTime()) / 86400000
  );

  return [
    mk("Daily Standup", todayOffset, 9, 0, 30, {
      organizer: "Alex Chen",
      attendees: ["Alex Chen", "You", "Team"],
      teamsLink: "https://teams.microsoft.com/l/meetup-join/mock-standup",
      description: "Quick sync on blockers.",
    }),
    mk("1:1 with Manager", todayOffset, 10, 0, 30, {
      organizer: "Jordan Lee",
      location: "Teams",
    }),
    mk("Architecture Review", todayOffset, 11, 0, 60, {
      organizer: "Sam Patel",
      description: "Review calendar extension DOM extraction approach.",
      location: "Conference Room B",
    }),
    mk("Overlapping Sync", todayOffset, 14, 0, 45, { organizer: "Chris" }),
    mk("Conflicting Call", todayOffset, 14, 15, 30, { organizer: "Dana" }),
    mk("Focus: Deep Work", todayOffset, 15, 30, 90, {
      description: "Blocked on calendar — personal block.",
    }),
    mk("Weekly Planning", 0, 13, 0, 60, {
      organizer: "Alex Chen",
      description: "Plan sprint goals.",
    }),
    mk("Weekly Planning", 2, 13, 0, 60, {
      organizer: "Alex Chen",
      description: "Plan sprint goals.",
    }),
    mk("Weekly Planning", 4, 13, 0, 60, { organizer: "Alex Chen" }),
    mk("Customer Demo", todayOffset + 1, 10, 0, 90, {
      organizer: "Sales Team",
      teamsLink: "https://teams.microsoft.com/l/meetup-join/mock-demo",
    }),
  ].map((m) => ({
    ...m,
    url: "https://outlook.office.com/calendar/view/week",
  }));
}

export const MOCK_EXTRACTION_META = {
  source: "outlook" as const,
  view: "week" as const,
  pageUrl: "https://outlook.office.com/calendar/view/week",
  warnings: ["Using mock data — disable in Settings to scan live pages."],
  manualScan: false,
  overallConfidence: 95,
};