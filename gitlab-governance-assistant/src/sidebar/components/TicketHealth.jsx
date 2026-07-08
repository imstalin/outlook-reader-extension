import { Section } from "./Section.jsx";

function badgeClassForScore(score) {
  if (score >= 80) return "ok";
  if (score >= 50) return "warn";
  return "error";
}

export function TicketHealth({ analysis }) {
  if (!analysis) return null;
  const { kind, governance, parsed } = analysis;
  const subject = analysis.issue || analysis.mr;
  if (!subject) return null;

  const typeLabel = (() => {
    if (kind === "mr") return "Merge Request";
    if (parsed?.urlSegment === "work_items") return "Work Item";
    return "Issue";
  })();

  return (
    <Section
      title="Ticket health"
      right={
        <span className={`badge ${badgeClassForScore(governance.score)}`}>
          {governance.score}/100
        </span>
      }
    >
      <div className="kv">
        <span className="k">Type</span>
        <span className="v">
          {typeLabel} #{subject.iid}
        </span>
        <span className="k">Title</span>
        <span className="v">{subject.title}</span>
        <span className="k">State</span>
        <span className="v">{subject.state}</span>
        <span className="k">Labels</span>
        <span className="v">
          {(subject.labels || []).map((l) => (
            <span key={l} className="badge" style={{ marginRight: 4 }}>
              {l}
            </span>
          ))}
        </span>
        {kind === "issue" ? (
          <>
            <span className="k">Assignees</span>
            <span className="v">
              {(subject.assignees || []).map((a) => a.name).join(", ") || "—"}
            </span>
            <span className="k">Due date</span>
            <span className="v">{subject.due_date || "—"}</span>
            <span className="k">Milestone</span>
            <span className="v">{subject.milestone?.title || "—"}</span>
          </>
        ) : (
          <>
            <span className="k">Reviewers</span>
            <span className="v">
              {(subject.reviewers || []).map((a) => a.name).join(", ") || "—"}
            </span>
          </>
        )}
      </div>

      <div style={{ marginTop: 12 }}>
        <strong style={{ fontSize: 12 }}>Governance checklist</strong>
        <ul className="checklist">
          {governance.findings.map((f) => (
            <li key={f.key} className={f.ok ? "ok" : "bad"}>
              <span className="marker" />
              <span>
                {f.label}
                {f.detail ? <span className="muted"> — {f.detail}</span> : null}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
