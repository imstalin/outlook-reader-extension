import { useState } from "react";
import { Section } from "./Section.jsx";

function statusClass(status) {
  if (status === "Available") return "ok";
  if (status === "Busy") return "warn";
  if (status === "Overloaded") return "error";
  return "error";
}

export function AssigneeSuggestions({
  suggestions,
  onAssign,
  pendingAssignment,
  setPendingAssignment,
  busy,
}) {
  if (!suggestions) return null;
  const { top } = suggestions;
  return (
    <Section
      title="Suggested assignees"
      right={
        <span className="muted">
          {top.length} of {suggestions.allCount} member(s)
        </span>
      }
    >
      {pendingAssignment ? (
        <div className="confirm-banner">
          Assign this ticket to <strong>@{pendingAssignment.member.username}</strong>?
          The current assignees will be replaced.
          <div className="actions">
            <button
              className="primary"
              disabled={busy}
              onClick={() => onAssign(pendingAssignment)}
            >
              Confirm assignment
            </button>
            <button
              className="ghost"
              disabled={busy}
              onClick={() => setPendingAssignment(null)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {top.length === 0 ? (
        <div className="empty">No suitable assignee found.</div>
      ) : (
        top.map((c) => (
          <div key={c.member.id} className="candidate">
            <div className="candidate-head">
              <div>
                <div className="candidate-name">{c.member.name}</div>
                <div className="muted">@{c.member.username}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div className={`badge ${statusClass(c.status)}`}>{c.status}</div>
                <div style={{ marginTop: 4 }}>
                  <span className="badge accent">Score {c.score}</span>
                </div>
              </div>
            </div>
            <div className="score-bar">
              <span style={{ width: `${c.score}%` }} />
            </div>
            <div className="candidate-reason">{c.reason}</div>
            <div className="candidate-breakdown">
              <span>workload {c.breakdown.workload}</span>
              <span>skill {c.breakdown.skill}</span>
              <span>priority {c.breakdown.priority}</span>
              <span>overdue {c.breakdown.overdue}</span>
              <span>blocker {c.breakdown.blocker}</span>
              <span>ownership {c.breakdown.ownership}</span>
            </div>
            <div className="candidate-breakdown" style={{ marginTop: 4 }}>
              <span>active {c.counts.active}</span>
              <span>overdue {c.counts.overdue}</span>
              <span>blocked {c.counts.blocked}</span>
              <span>open MRs {c.counts.mrs}</span>
            </div>
            <div style={{ marginTop: 8 }}>
              <button
                className="primary"
                disabled={busy || c.status === "Not recommended"}
                onClick={() => setPendingAssignment(c)}
              >
                Assign to {c.member.name.split(/\s+/)[0]}
              </button>
            </div>
          </div>
        ))
      )}
    </Section>
  );
}
