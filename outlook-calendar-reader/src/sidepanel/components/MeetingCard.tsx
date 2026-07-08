import type { EnrichedMeeting } from "../../types/calendar";
import { minutesToTimeLabel } from "../../content/utils/dateTime";
import { MSG } from "../../types/messages";
import { sendMessage } from "../bridge";

interface Props {
  meeting: EnrichedMeeting;
}

const STATUS_CLASS: Record<string, string> = {
  current: "meeting-card--current",
  next: "meeting-card--next",
  past: "meeting-card--past",
  upcoming: "",
};

export function MeetingCard({ meeting }: Props) {
  const openMeeting = () => {
    const url = meeting.teamsLink || meeting.url;
    if (url) void sendMessage({ type: MSG.OPEN_MEETING_URL, payload: { url } });
  };

  return (
    <article
      className={`meeting-card ${STATUS_CLASS[meeting.timeStatus] || ""} ${
        meeting.hasConflict ? "meeting-card--conflict" : ""
      } ${meeting.missingAgenda ? "meeting-card--no-agenda" : ""}`}
    >
      <header className="meeting-card__header">
        <h3 className="meeting-card__title">{meeting.title}</h3>
        <span className={`confidence confidence--${meeting.confidence}`}>
          {meeting.confidence}
        </span>
      </header>

      <p className="meeting-card__time">
        {meeting.startTime} – {meeting.endTime}
        <span className="meeting-card__status">{meeting.timeStatus}</span>
      </p>

      {meeting.organizer && (
        <p className="meeting-card__meta">Organizer: {meeting.organizer}</p>
      )}
      {meeting.location && (
        <p className="meeting-card__meta">Location: {meeting.location}</p>
      )}
      {meeting.attendees && meeting.attendees.length > 0 && (
        <p className="meeting-card__meta">
          Attendees: {meeting.attendees.slice(0, 5).join(", ")}
          {meeting.attendees.length > 5 ? "…" : ""}
        </p>
      )}
      {meeting.description && (
        <p className="meeting-card__desc">{meeting.description.slice(0, 160)}</p>
      )}
      {meeting.missingAgenda && (
        <p className="meeting-card__warn">No agenda captured</p>
      )}
      {meeting.hasConflict && (
        <p className="meeting-card__warn">
          Overlaps with: {meeting.conflictWith.join(", ")}
        </p>
      )}

      {(meeting.teamsLink || meeting.url) && (
        <button type="button" className="btn btn--ghost btn--sm" onClick={openMeeting}>
          Open in {meeting.source === "teams" ? "Teams" : "Outlook"}
        </button>
      )}
    </article>
  );
}

export function FocusBlockCard({
  startMinutes,
  endMinutes,
  durationMinutes,
}: {
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
}) {
  return (
    <div className="focus-block">
      <span className="focus-block__label">Free focus slot</span>
      <span>
        {minutesToTimeLabel(startMinutes)} – {minutesToTimeLabel(endMinutes)} (
        {Math.round(durationMinutes / 60 * 10) / 10}h)
      </span>
    </div>
  );
}
