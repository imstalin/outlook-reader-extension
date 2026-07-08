import type { CalendarMeeting, ConflictGroup } from "../types/calendar";

/** Map meeting id → titles of overlapping meetings. */
export function buildConflictMap(meetings: CalendarMeeting[]): Map<string, string[]> {
  const map = new Map<string, string[]>();

  for (let i = 0; i < meetings.length; i++) {
    for (let j = i + 1; j < meetings.length; j++) {
      const a = meetings[i];
      const b = meetings[j];
      if (a.date !== b.date) continue;
      if (a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes) {
        if (!map.has(a.id)) map.set(a.id, []);
        if (!map.has(b.id)) map.set(b.id, []);
        map.get(a.id)!.push(b.title);
        map.get(b.id)!.push(a.title);
      }
    }
  }
  return map;
}

export function detectConflicts(meetings: CalendarMeeting[]): ConflictGroup[] {
  const groups: ConflictGroup[] = [];
  const seen = new Set<string>();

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
        overlapMinutes: Math.max(0, overlapEnd - overlapStart),
      });
    }
  }
  return groups;
}

export function hasOverlap(a: CalendarMeeting, b: CalendarMeeting): boolean {
  if (a.date !== b.date) return false;
  return a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;
}
