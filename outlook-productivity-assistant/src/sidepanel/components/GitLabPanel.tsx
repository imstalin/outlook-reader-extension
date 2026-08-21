import { useEffect, useState } from "react";
import type { GitLabIssueDraft } from "../../types/gitlab";
import type { AppSettings } from "../../types/messages";
import type { EmailThread } from "../../types/thread";

interface Props {
  draft: GitLabIssueDraft | null;
  thread: EmailThread | null;
  settings: AppSettings | null;
  loading: boolean;
  onSuggest: () => Promise<GitLabIssueDraft>;
  onCreate: (
    projectId: string,
    draft: GitLabIssueDraft,
    options: { attachEmail: boolean }
  ) => Promise<{ webUrl: string; attachedEmail?: string }>;
}

export function GitLabPanel({
  draft: initialDraft,
  thread,
  settings,
  loading,
  onSuggest,
  onCreate,
}: Props) {
  const [draft, setDraft] = useState<GitLabIssueDraft | null>(initialDraft);
  const [projectId, setProjectId] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [attachEmail, setAttachEmail] = useState(true);
  const [result, setResult] = useState<string | null>(null);
  const [attachedName, setAttachedName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialDraft) setDraft(initialDraft);
  }, [initialDraft]);

  useEffect(() => {
    if (settings?.gitlab.defaultProjectId) {
      setProjectId(settings.gitlab.defaultProjectId);
    }
  }, [settings]);

  function update(partial: Partial<GitLabIssueDraft>) {
    setDraft((d) => (d ? { ...d, ...partial } : d));
  }

  async function suggest() {
    setError(null);
    const d = await onSuggest();
    setDraft(d);
  }

  async function create(confirmed: boolean) {
    if (!draft) return;
    setError(null);
    setResult(null);
    setAttachedName(null);
    if (!confirmed) {
      setConfirm(true);
      return;
    }
    try {
      const res = await onCreate(projectId, draft, {
        attachEmail: attachEmail && Boolean(thread),
      });
      setResult(res.webUrl);
      setAttachedName(res.attachedEmail ?? null);
      setConfirm(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setConfirm(false);
    }
  }

  if (!settings?.gitlab.baseUrl || !settings?.gitlab.token) {
    return (
      <p className="muted">
        Configure GitLab base URL and PAT in the extension popup settings.
      </p>
    );
  }

  if (!draft) {
    return (
      <div className="empty-state">
        <p>Suggest a GitLab issue from the current email thread.</p>
        <button className="btn btn-primary" onClick={suggest} disabled={loading}>
          Suggest GitLab task
        </button>
      </div>
    );
  }

  return (
    <div className="stack">
      <label>
        Project ID or path
        <input
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          placeholder="group/project or numeric id"
        />
      </label>
      <label>
        Title
        <input value={draft.title} onChange={(e) => update({ title: e.target.value })} />
      </label>
      <label>
        Description
        <textarea
          rows={6}
          value={draft.description}
          onChange={(e) => update({ description: e.target.value })}
        />
      </label>
      <label>
        Acceptance criteria (one per line)
        <textarea
          rows={4}
          value={draft.acceptanceCriteria.join("\n")}
          onChange={(e) =>
            update({ acceptanceCriteria: e.target.value.split("\n").filter(Boolean) })
          }
        />
      </label>
      <div className="row">
        <label>
          Priority
          <select
            value={draft.priority}
            onChange={(e) =>
              update({ priority: e.target.value as GitLabIssueDraft["priority"] })
            }
          >
            {(["low", "medium", "high", "critical"] as const).map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </label>
        <label>
          Due date
          <input
            type="date"
            value={draft.dueDate || ""}
            onChange={(e) => update({ dueDate: e.target.value || undefined })}
          />
        </label>
      </div>
      <label>
        Assignee (GitLab username)
        <input
          value={draft.assigneeUsername || ""}
          onChange={(e) => update({ assigneeUsername: e.target.value || undefined })}
        />
      </label>
      <label>
        Labels (comma-separated)
        <input
          value={draft.labels.join(", ")}
          onChange={(e) =>
            update({ labels: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })
          }
        />
      </label>

      <label className="checkbox">
        <input
          type="checkbox"
          checked={attachEmail && Boolean(thread)}
          disabled={!thread}
          onChange={(e) => setAttachEmail(e.target.checked)}
        />
        <span>
          Attach email thread
          {thread ? (
            <span className="hint"> as HTML — {thread.subject}</span>
          ) : (
            <span className="hint"> (open an email in Outlook first)</span>
          )}
        </span>
      </label>

      {confirm && (
        <div className="banner banner-warn">
          <p>Create this issue in GitLab?</p>
          {attachEmail && thread && (
            <p className="hint">The email “{thread.subject}” will be attached as an HTML file.</p>
          )}
          <div className="row">
            <button className="btn btn-primary" onClick={() => create(true)} disabled={loading}>
              Confirm create
            </button>
            <button className="btn btn-ghost" onClick={() => setConfirm(false)}>Cancel</button>
          </div>
        </div>
      )}

      {!confirm && (
        <div className="row">
          <button className="btn btn-accent" onClick={() => create(false)} disabled={loading || !projectId}>
            Create issue…
          </button>
          <button className="btn btn-ghost" onClick={suggest} disabled={loading}>
            Re-suggest
          </button>
        </div>
      )}

      {error && <p className="banner banner-error">{error}</p>}
      {result && (
        <p className="banner banner-ok">
          Created: <a href={result} target="_blank" rel="noreferrer">{result}</a>
          {attachedName ? <span className="hint"> · attached {attachedName}</span> : null}
        </p>
      )}
    </div>
  );
}
