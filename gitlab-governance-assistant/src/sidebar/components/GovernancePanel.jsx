import { Section } from "./Section.jsx";

export function GovernancePanel({
  governanceComment,
  setGovernanceComment,
  busy,
  onBuild,
  onPost,
  pendingPost,
  setPendingPost,
}) {
  return (
    <Section title="Governance comment">
      {pendingPost ? (
        <div className="confirm-banner">
          Post this governance comment to the ticket?
          <div className="actions">
            <button className="primary" disabled={busy} onClick={onPost}>
              Confirm post
            </button>
            <button
              className="ghost"
              disabled={busy}
              onClick={() => setPendingPost(false)}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
      <div className="btn-row">
        <button className="primary" disabled={busy} onClick={onBuild}>
          {busy ? <span className="spinner" /> : "Build governance comment"}
        </button>
        <button
          disabled={busy || !governanceComment}
          onClick={() => setPendingPost(true)}
        >
          Post to ticket
        </button>
      </div>
      <textarea
        className="reply"
        value={governanceComment || ""}
        placeholder="Click 'Build governance comment' to generate a checklist comment for the assignee."
        onChange={(e) => setGovernanceComment(e.target.value)}
      />
      <div className="muted" style={{ marginTop: 6 }}>
        Confirmation is required before posting.
      </div>
    </Section>
  );
}
