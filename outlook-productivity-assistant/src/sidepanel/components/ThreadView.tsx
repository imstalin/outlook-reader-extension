import type { EmailThread } from "../../types/thread";

export function ThreadView({ thread }: { thread: EmailThread | null }) {
  if (!thread) {
    return (
      <p className="muted">
        No thread captured. Open an email in Outlook Web — capture happens automatically.
      </p>
    );
  }

  return (
    <div className="stack">
      {thread.warnings?.map((w, i) => (
        <div key={i} className="banner banner-warn">{w}</div>
      ))}
      {thread.messages.map((m) => (
        <article key={m.id} className={`message ${m.isLatest ? "message-latest" : ""}`}>
          <header className="message-head">
            <strong>{m.sender.name || m.sender.email}</strong>
            {m.sentAt && <span className="muted">{m.sentAt}</span>}
            {m.isLatest && <span className="badge badge-accent">Latest</span>}
          </header>
          {m.to.length > 0 && (
            <p className="meta">
              To: {m.to.map((p) => p.name || p.email).join(", ")}
            </p>
          )}
          {m.attachments.length > 0 && (
            <p className="meta">
              Attachments: {m.attachments.map((a) => a.name).join(", ")}
            </p>
          )}
          <pre className="body-preview">{m.bodyText.slice(0, 1500)}</pre>
        </article>
      ))}
    </div>
  );
}
