import { DATE_PATTERN, TIME_RANGE_PATTERN } from "../../utils/constants";

const MONTHS: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

export function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function todayIsoDate(): string {
  const now = new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

export function parseTimeToMinutes(timeStr: string): number | null {
  const cleaned = timeStr.trim().replace(/\u202f/g, " ");
  const match = cleaned.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM|am|pm)?$/);
  if (!match) return null;

  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2] || "0", 10);
  const ampm = match[3]?.toUpperCase();

  if (ampm === "PM" && hours < 12) hours += 12;
  if (ampm === "AM" && hours === 12) hours = 0;

  return hours * 60 + minutes;
}

export function minutesToTimeLabel(minutes: number): string {
  const h24 = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

export function parseDateFromText(text: string, fallbackYear?: number): string | null {
  const year = fallbackYear ?? new Date().getFullYear();

  const longMatch = text.match(
    /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+([A-Za-z]+)\s+(\d{1,2})(?:,?\s+(\d{4}))?\b/i
  );
  if (longMatch) {
    const monthKey = longMatch[1].toLowerCase().slice(0, 3);
    const month = MONTHS[longMatch[1].toLowerCase()] ?? MONTHS[monthKey];
    const day = parseInt(longMatch[2], 10);
    const y = longMatch[3] ? parseInt(longMatch[3], 10) : year;
    if (month !== undefined && day) return toIsoDate(y, month, day);
  }

  const slashMatch = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (slashMatch) {
    const m = parseInt(slashMatch[1], 10) - 1;
    const d = parseInt(slashMatch[2], 10);
    let y = slashMatch[3] ? parseInt(slashMatch[3], 10) : year;
    if (y < 100) y += 2000;
    if (m >= 0 && m <= 11 && d >= 1 && d <= 31) return toIsoDate(y, m, d);
  }

  if (DATE_PATTERN.test(text)) {
    return parseDateFromText(text.match(DATE_PATTERN)?.[0] || "", year);
  }

  return null;
}

export function parseTimeRange(
  text: string
): { startMinutes: number; endMinutes: number; startLabel: string; endLabel: string } | null {
  const match = text.match(TIME_RANGE_PATTERN);
  if (!match) return null;

  const startMinutes = parseTimeToMinutes(match[1]);
  let endMinutes = parseTimeToMinutes(match[2]);
  if (startMinutes === null || endMinutes === null) return null;

  if (endMinutes <= startMinutes) endMinutes += 12 * 60;

  return {
    startMinutes,
    endMinutes,
    startLabel: match[1].trim(),
    endLabel: match[2].trim(),
  };
}

export function isoDateTime(date: string, minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${date}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`;
}

export function getWeekStart(date = new Date()): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function formatDayLabel(isoDate: string): string {
  const d = new Date(`${isoDate}T12:00:00`);
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function isSameDay(isoA: string, isoB: string): boolean {
  return isoA.slice(0, 10) === isoB.slice(0, 10);
}

export function nowMinutes(): number {
  const n = new Date();
  return n.getHours() * 60 + n.getMinutes();
}
