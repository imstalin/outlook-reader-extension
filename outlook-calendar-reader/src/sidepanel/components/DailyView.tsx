import type { EnrichedMeeting, ProductivitySummary } from "../../types/calendar";
import { computeFocusBlocks } from "../../utils/scheduleGrouping";
import { FocusBlockCard, MeetingCard } from "./MeetingCard";

interface Props {
  meetings: EnrichedMeeting[];
  summary: ProductivitySummary;
  allMeetings: import("../../types/calendar").CalendarMeeting[];
  workStart: number;
  workEnd: number;
  minFocus: number;
}

export function DailyView({
  meetings,
  summary,
  allMeetings,
  workStart,
  workEnd,
  minFocus,
}: Props) {
  const focusBlocks = computeFocusBlocks(
    allMeetings,
    summary.date,
    workStart,
    workEnd,
    minFocus
  );

  if (meetings.length === 0) {
    return (
      <section className="panel-section">
        <p className="empty-state">No meetings found for today in the extracted data.</p>
      </section>
    );
  }

  // Interleave focus blocks between meetings for timeline feel
  const items: Array<{ type: "meeting"; data: EnrichedMeeting } | { type: "focus"; data: typeof focusBlocks[0] }> = [];
  let focusIdx = 0;
  for (const m of meetings) {
    while (
      focusIdx < focusBlocks.length &&
      focusBlocks[focusIdx].endMinutes <= m.startMinutes
    ) {
      items.push({ type: "focus", data: focusBlocks[focusIdx] });
      focusIdx++;
    }
    items.push({ type: "meeting", data: m });
  }
  while (focusIdx < focusBlocks.length) {
    items.push({ type: "focus", data: focusBlocks[focusIdx] });
    focusIdx++;
  }

  return (
    <section className="panel-section">
      <h2 className="panel-section__title">Today&apos;s Schedule</h2>
      <div className="timeline">
        {items.map((item, i) =>
          item.type === "meeting" ? (
            <MeetingCard key={item.data.id} meeting={item.data} />
          ) : (
            <FocusBlockCard key={`focus-${i}`} {...item.data} />
          )
        )}
      </div>
    </section>
  );
}
