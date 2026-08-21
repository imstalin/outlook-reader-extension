import { useCallback, useEffect, useState } from "react";
import type { ThreadAnalysis } from "../../types/analysis";
import type { AppSettings } from "../../types/messages";
import type { GitLabIssueDraft } from "../../types/gitlab";
import { useBackground } from "./hooks/useBackground";
import { useThread } from "./hooks/useThread";
import { BriefPanel } from "./components/BriefPanel";
import { ThreadView } from "./components/ThreadView";
import { ReplyPanel } from "./components/ReplyPanel";
import { GitLabPanel } from "./components/GitLabPanel";

type Tab = "brief" | "thread" | "reply" | "gitlab";

const TABS: { id: Tab; label: string }[] = [
  { id: "brief", label: "Brief" },
  { id: "thread", label: "Thread" },
  { id: "reply", label: "Reply" },
  { id: "gitlab", label: "GitLab" },
];

export function App() {
  const { thread, loading: threadLoading, refresh } = useThread();
  const { send, loading, error, setError } = useBackground();
  const [tab, setTab] = useState<Tab>("brief");
  const [analysis, setAnalysis] = useState<ThreadAnalysis | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);

  useEffect(() => {
    send<AppSettings>("getSettings").then(setSettings).catch(() => {});
  }, [send]);

  const analyze = useCallback(async () => {
    setError(null);
    const result = await send<ThreadAnalysis>("analyzeThread", {});
    setAnalysis(result);
  }, [send, setError]);

  return (
    <div className="app">
      <header className="header">
        <div>
          <h1>Outlook Assistant</h1>
          <p className="subtitle">Productivity · AI · GitLab</p>
        </div>
        <a className="btn btn-ghost btn-sm" href="popup.html" target="_blank" rel="noreferrer" title="Settings">
          ⚙
        </a>
      </header>

      <div className="thread-bar">
        <div className="thread-meta">
          <strong>{thread?.subject ?? "No email selected"}</strong>
          {thread && (
            <span className="muted">
              {thread.messages.length} message{thread.messages.length !== 1 ? "s" : ""}
              {" · "}
              {thread.latestMessage.sender.name || thread.latestMessage.sender.email}
            </span>
          )}
        </div>
        <button className="btn btn-sm btn-primary" onClick={refresh} disabled={threadLoading}>
          {threadLoading ? "…" : "Refresh"}
        </button>
      </div>

      {error && (
        <div className="banner banner-error">
          {error}
          <button type="button" className="btn-link" onClick={() => setError(null)}>Dismiss</button>
        </div>
      )}

      <nav className="tabs" role="tablist">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            className={`tab ${tab === t.id ? "tab-active" : ""}`}
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <main className="panel">
        {tab === "brief" && (
          <BriefPanel analysis={analysis} loading={loading} onAnalyze={analyze} />
        )}
        {tab === "thread" && <ThreadView thread={thread} />}
        {tab === "reply" && (
          <ReplyPanel
            loading={loading}
            defaultTone={analysis?.suggestedReplyTone}
            onGenerate={async (tone) => {
              const res = await send<{ text: string }>("suggestReply", { tone });
              return res.text;
            }}
            onInsert={async (text) => {
              await send("insertReply", { text });
            }}
          />
        )}
        {tab === "gitlab" && (
          <GitLabPanel
            draft={analysis?.suggestedGitLabIssue ?? null}
            thread={thread}
            settings={settings}
            loading={loading}
            onSuggest={async () => {
              if (!analysis) {
                const a = await send<ThreadAnalysis>("analyzeThread", {});
                setAnalysis(a);
                return a.suggestedGitLabIssue;
              }
              return send<GitLabIssueDraft>("suggestGitLabIssue", { analysis });
            }}
            onCreate={async (projectId, draft, options) =>
              send<{ webUrl: string; attachedEmail?: string }>("createGitLabIssue", {
                projectId,
                draft,
                confirmed: true,
                attachEmail: options.attachEmail,
              })
            }
          />
        )}
      </main>
    </div>
  );
}
