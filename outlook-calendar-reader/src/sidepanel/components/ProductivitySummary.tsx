import type { ProductivitySummary } from "../../types/calendar";

interface Props {
  summary: ProductivitySummary;
}

export function ProductivitySummaryPanel({ summary }: Props) {
  return (
    <section className="panel-section summary-panel">
      <h2 className="panel-section__title">Productivity Summary</h2>
      <div className="summary-grid">
        <div className="summary-stat">
          <span className="summary-stat__value">{summary.totalMeetings}</span>
          <span className="summary-stat__label">Meetings today</span>
        </div>
        <div className="summary-stat">
          <span className="summary-stat__value">{summary.totalMeetingHours}h</span>
          <span className="summary-stat__label">Meeting hours</span>
        </div>
        <div className="summary-stat">
          <span className="summary-stat__value">
            {Math.round(summary.availableFocusMinutes / 60 * 10) / 10}h
          </span>
          <span className="summary-stat__label">Focus time</span>
        </div>
        <div className="summary-stat">
          <span className="summary-stat__value">{summary.conflicts.length}</span>
          <span className="summary-stat__label">Conflicts</span>
        </div>
      </div>

      {summary.firstMeeting && (
        <p className="summary-line">
          First: {summary.firstMeeting.startTime} — {summary.firstMeeting.title}
        </p>
      )}
      {summary.lastMeeting && (
        <p className="summary-line">
          Last: {summary.lastMeeting.endTime} — {summary.lastMeeting.title}
        </p>
      )}
      {summary.meetingsNeedingPrep.length > 0 && (
        <p className="summary-line warn">
          {summary.meetingsNeedingPrep.length} meeting(s) may need preparation
        </p>
      )}
      {summary.suggestedReminders.length > 0 && (
        <ul className="summary-reminders">
          {summary.suggestedReminders.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function ConflictWarnings({
  conflicts,
}: {
  conflicts: ProductivitySummary["conflicts"];
}) {
  if (!conflicts.length) return null;
  return (
    <section className="panel-section conflict-panel">
      <h2 className="panel-section__title">Conflict Warnings</h2>
      <ul>
        {conflicts.map((c) => (
          <li key={c.meetingIds.join("-")} className="conflict-item">
            {c.titles.join(" ↔ ")} — {c.overlapMinutes} min overlap
          </li>
        ))}
      </ul>
    </section>
  );
}
