import type { ThreadAnalysis } from "../../types/analysis";

interface Props {
  analysis: ThreadAnalysis | null;
  loading: boolean;
  onAnalyze: () => void;
}

export function BriefPanel({ analysis, loading, onAnalyze }: Props) {
  if (!analysis) {
    return (
      <div className="empty-state">
        <p>Capture an email thread, then analyze it for a manager brief.</p>
        <button className="btn btn-primary" onClick={onAnalyze} disabled={loading}>
          {loading ? "Analyzing…" : "Analyze thread"}
        </button>
      </div>
    );
  }

  const mb = analysis.managerBrief;

  return (
    <div className="stack">
      {analysis.risks.length > 0 && (
        <Section title={`Risks (${analysis.risks.length})`}>
          <ul className="risk-list">
            {analysis.risks.map((r, i) => (
              <li key={i} className={`risk risk-${r.severity}`}>
                <span className="badge">{r.type}</span> {r.message}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Summary">
        <p>{analysis.summary}</p>
      </Section>

      <Section title="What happened?">
        <p>{mb.whatHappened || "—"}</p>
      </Section>

      <Section title="Who owns it?">
        {mb.whoOwnsIt.length ? (
          <ul>{mb.whoOwnsIt.map((o, i) => <li key={i}>{o}</li>)}</ul>
        ) : (
          <p className="muted">Unclear — review thread.</p>
        )}
      </Section>

      <Section title="What is pending?">
        {mb.whatIsPending.length ? (
          <ul>{mb.whatIsPending.map((p, i) => <li key={i}>{p}</li>)}</ul>
        ) : (
          <p className="muted">None identified.</p>
        )}
      </Section>

      <Section title="Decision needed?">
        <p>{mb.decisionNeeded || "None"}</p>
      </Section>

      {analysis.actionItems.length > 0 && (
        <Section title="Action items">
          <ul>
            {analysis.actionItems.map((a, i) => (
              <li key={i}>
                {a.text}
                {a.owner ? ` — ${a.owner}` : ""}
                {a.dueDate ? ` (due ${a.dueDate})` : ""}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {analysis.blockers.length > 0 && (
        <Section title="Blockers">
          <ul>{analysis.blockers.map((b, i) => <li key={i}>{b}</li>)}</ul>
        </Section>
      )}

      <button className="btn btn-ghost" onClick={onAnalyze} disabled={loading}>
        Re-analyze
      </button>
    </div>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}
