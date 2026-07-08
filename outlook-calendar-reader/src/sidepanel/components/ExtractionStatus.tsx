import type { ExtractionResult } from "../../types/calendar";
import type { ActiveTabInfo } from "../../types/messages";

interface Props {
  extraction: ExtractionResult | null;
  tabInfo: ActiveTabInfo | null;
  loading: boolean;
  error: string | null;
}

export function ExtractionStatus({ extraction, tabInfo, loading, error }: Props) {
  return (
    <section className="extraction-status">
      {loading && <span className="badge badge--info">Scanning…</span>}
      {error && <span className="badge badge--error">{error}</span>}
      {extraction && (
        <>
          <span className="badge">{extraction.source}</span>
          <span className="badge">{extraction.view} view</span>
          <span className="badge">
            {extraction.meetings.length} meetings · {extraction.overallConfidence}% confidence
          </span>
          {extraction.manualScan && <span className="badge badge--warn">Manual scan</span>}
        </>
      )}
      {tabInfo && !tabInfo.isCalendarPage && (
        <span className="badge badge--warn">
          {tabInfo.source === "teams"
            ? "Open Calendar in Teams (left nav), then Refresh"
            : "Active tab is not a calendar page — open Outlook/Teams Calendar or enable mock data"}
        </span>
      )}
      {extraction?.warnings.map((w) => (
        <p key={w} className="extraction-warning">{w}</p>
      ))}
    </section>
  );
}
