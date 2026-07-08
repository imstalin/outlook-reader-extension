import { Section } from "./Section.jsx";

export function ReplyPanel({
  reply,
  setReply,
  source,
  busy,
  onSuggest,
  onSuggestAI,
  onInsert,
  aiEnabled,
}) {
  return (
    <Section
      title="Suggested reply"
      right={
        source ? (
          <span className="badge accent">{source === "ai" ? "AI" : "local"}</span>
        ) : null
      }
    >
      <div className="btn-row">
        <button className="primary" disabled={busy} onClick={onSuggest}>
          {busy ? <span className="spinner" /> : "Draft reply"}
        </button>
        <button
          disabled={busy || !aiEnabled}
          onClick={onSuggestAI}
          title={aiEnabled ? "Use the configured AI backend" : "Enable AI backend in settings"}
        >
          Draft via AI
        </button>
        <button disabled={busy || !reply} onClick={onInsert}>
          Insert into GitLab
        </button>
      </div>
      <textarea
        className="reply"
        value={reply || ""}
        placeholder="Click 'Draft reply' to generate a structured status update. You can edit before inserting."
        onChange={(e) => setReply(e.target.value)}
      />
      <div className="muted" style={{ marginTop: 6 }}>
        The reply is inserted into the GitLab comment box. It is never posted
        automatically.
      </div>
    </Section>
  );
}
