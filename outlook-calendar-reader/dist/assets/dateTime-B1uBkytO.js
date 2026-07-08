import { T as TIME_RANGE_PATTERN, D as DATE_PATTERN } from "./constants-DINgXmfB.js";
const MONTHS = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11
};
function toIsoDate(year, month, day) {
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
function todayIsoDate() {
  const now = /* @__PURE__ */ new Date();
  return toIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}
function parseTimeToMinutes(timeStr) {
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
function minutesToTimeLabel(minutes) {
  const h24 = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}
function parseDateFromText(text, fallbackYear) {
  const year = fallbackYear ?? (/* @__PURE__ */ new Date()).getFullYear();
  const longMatch = text.match(
    /\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*,?\s+([A-Za-z]+)\s+(\d{1,2})(?:,?\s+(\d{4}))?\b/i
  );
  if (longMatch) {
    const monthKey = longMatch[1].toLowerCase().slice(0, 3);
    const month = MONTHS[longMatch[1].toLowerCase()] ?? MONTHS[monthKey];
    const day = parseInt(longMatch[2], 10);
    const y = longMatch[3] ? parseInt(longMatch[3], 10) : year;
    if (month !== void 0 && day) return toIsoDate(y, month, day);
  }
  const slashMatch = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/);
  if (slashMatch) {
    const m = parseInt(slashMatch[1], 10) - 1;
    const d = parseInt(slashMatch[2], 10);
    let y = slashMatch[3] ? parseInt(slashMatch[3], 10) : year;
    if (y < 100) y += 2e3;
    if (m >= 0 && m <= 11 && d >= 1 && d <= 31) return toIsoDate(y, m, d);
  }
  if (DATE_PATTERN.test(text)) {
    return parseDateFromText(text.match(DATE_PATTERN)?.[0] || "", year);
  }
  return null;
}
function parseTimeRange(text) {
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
    endLabel: match[2].trim()
  };
}
function isoDateTime(date, minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${date}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`;
}
function getWeekStart(date = /* @__PURE__ */ new Date()) {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}
function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}
function nowMinutes() {
  const n = /* @__PURE__ */ new Date();
  return n.getHours() * 60 + n.getMinutes();
}
export {
  parseDateFromText as a,
  addDays as b,
  toIsoDate as c,
  getWeekStart as g,
  isoDateTime as i,
  minutesToTimeLabel as m,
  nowMinutes as n,
  parseTimeRange as p,
  todayIsoDate as t
};
//# sourceMappingURL=dateTime-B1uBkytO.js.map
