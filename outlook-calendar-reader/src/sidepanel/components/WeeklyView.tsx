import type { WeekSummary } from "../../types/calendar";
import { minutesToTimeLabel } from "../../content/utils/dateTime";
import { MeetingCard } from "./MeetingCard";

interface Props {
  week: WeekSummary;
}

export function WeeklyView({ week }: Props) {
  return (
    <section className="panel-section">
      <h2 className="panel-section__title">
        Week {week.weekStart} — {week.weekEnd}
      </h2>
      <div className="week-stats">
        <span>{week.totalMeetings} meetings</span>
        <span>{week.totalMeetingHours}h total</span>
        <span>{Math.round(week.totalFocusMinutes / 60 * 10) / 10}h focus</span>
        {week.heaviestDay && <span className="warn">Heavy day: {week.heaviestDay}</span>}
      </div>
      {week.recurringCandidates.length > 0 && (
        <p className="recurring-hint">
          Recurring candidates: {week.recurringCandidates.join(", ")}
        </p>
      )}
      {week.days.map((day) => (
        <div key={day.date} className={`week-day ${day.isHeavyDay ? "week-day--heavy" : ""}`}>
          <header className="week-day__header">
            <h3>{day.dayLabel}</h3>
            <span>
              {day.totalMeetings} mtgs ·{" "}
              {Math.round(day.totalMeetingMinutes / 60 * 10) / 10}h
            </span>
          </header>
          {day.focusBlocks.length > 0 && (
            <p className="week-day__focus">
              Focus:{" "}
              {day.focusBlocks
                .map(
                  (b) =>
                    `${minutesToTimeLabel(b.startMinutes)}-${minutesToTimeLabel(b.endMinutes)}`
                )
                .join(", ")}
            </p>
          )}
          {day.meetings.length === 0 ? (
            <p className="week-day__empty">No meetings</p>
          ) : (
            day.meetings.map((m) => <MeetingCard key={m.id} meeting={m} />)
          )}
        </div>
      ))}
    </section>
  );
}
