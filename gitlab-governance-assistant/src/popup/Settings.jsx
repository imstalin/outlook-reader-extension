import { useEffect, useState, useCallback } from "react";
import { getSettings, setSettings } from "../services/storage.js";

function StatusLine({ status }) {
  if (!status?.text) return null;
  return <div className={`status ${status.type}`}>{status.text}</div>;
}

export function Settings() {
  const [baseUrl, setBaseUrl] = useState("");
  const [token, setToken] = useState("");
  const [showToken, setShowToken] = useState(false);
  const [enableAIBackend, setEnableAIBackend] = useState(false);
  const [aiBackendUrl, setAIBackendUrl] = useState("");
  const [staleThresholdDays, setStaleThresholdDays] = useState(2);
  const [status, setStatus] = useState({ type: "", text: "" });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getSettings().then((s) => {
      setBaseUrl(s.baseUrl || "");
      setToken(s.token || "");
      setEnableAIBackend(!!s.enableAIBackend);
      setAIBackendUrl(s.aiBackendUrl || "");
      setStaleThresholdDays(s.staleThresholdDays ?? 2);
    });
  }, []);

  const save = useCallback(
    async (extra = {}) => {
      setSaving(true);
      try {
        await setSettings({
          baseUrl: baseUrl.trim().replace(/\/+$/, ""),
          token: token.trim(),
          enableAIBackend,
          aiBackendUrl: aiBackendUrl.trim(),
          staleThresholdDays: Number(staleThresholdDays) || 2,
          ...extra,
        });
        setStatus({ type: "ok", text: "Saved." });
      } catch (e) {
        setStatus({ type: "error", text: e.message });
      } finally {
        setSaving(false);
      }
    },
    [baseUrl, token, enableAIBackend, aiBackendUrl, staleThresholdDays]
  );

  const testConnection = useCallback(async () => {
    setStatus({ type: "", text: "Testing…" });
    // Always save first so the background worker uses the latest values.
    await save();
    chrome.runtime.sendMessage({ type: "testConnection" }, (response) => {
      if (chrome.runtime.lastError) {
        setStatus({ type: "error", text: chrome.runtime.lastError.message });
        return;
      }
      if (response?.ok) {
        setStatus({
          type: "ok",
          text: `Connected as ${response.data.name} (@${response.data.username}).`,
        });
      } else {
        setStatus({ type: "error", text: response?.error || "Connection failed." });
      }
    });
  }, [save]);

  return (
    <div>
      <h1>GitLab Governance Assistant</h1>
      <div className="muted">
        Settings are stored in <code>chrome.storage.sync</code>. The token is
        only sent to the GitLab base URL configured below.
      </div>

      <label htmlFor="baseUrl">GitLab base URL</label>
      <input
        id="baseUrl"
        type="url"
        placeholder="https://gitlab.com or https://gitlab.example.com"
        value={baseUrl}
        onChange={(e) => setBaseUrl(e.target.value)}
      />

      <label htmlFor="token">Personal access token (scope: api)</label>
      <div className="row">
        <input
          id="token"
          type={showToken ? "text" : "password"}
          placeholder="glpat-xxxxxxxxxxxxxxxxxxxx"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          spellCheck={false}
          autoComplete="off"
        />
        <button
          type="button"
          className="secondary"
          style={{ marginTop: 0, flex: "0 0 70px" }}
          onClick={() => setShowToken((v) => !v)}
        >
          {showToken ? "Hide" : "Show"}
        </button>
      </div>

      <label htmlFor="stale">Staleness threshold (working days)</label>
      <input
        id="stale"
        type="text"
        inputMode="numeric"
        value={String(staleThresholdDays)}
        onChange={(e) => setStaleThresholdDays(e.target.value)}
      />

      <hr />

      <div className="checkbox">
        <input
          id="ai"
          type="checkbox"
          checked={enableAIBackend}
          onChange={(e) => setEnableAIBackend(e.target.checked)}
        />
        <label htmlFor="ai" style={{ marginTop: 0 }}>
          Enable optional AI backend for reply drafting
        </label>
      </div>
      <div className="muted">
        When enabled, the extension sends the title, labels and the last 5
        comments to the URL below. Nothing else (no PAT, no member list).
      </div>

      <label htmlFor="aiUrl">AI backend URL</label>
      <input
        id="aiUrl"
        type="url"
        disabled={!enableAIBackend}
        placeholder="https://your-internal-llm.example.com/draft-reply"
        value={aiBackendUrl}
        onChange={(e) => setAIBackendUrl(e.target.value)}
      />

      <div className="row" style={{ marginTop: 16 }}>
        <button disabled={saving} onClick={() => save()}>
          {saving ? "Saving…" : "Save"}
        </button>
        <button disabled={saving} className="secondary" onClick={testConnection}>
          Test connection
        </button>
      </div>

      <hr />

      <div className="muted">
        Hidden the floating <strong>GGA</strong> button on the current tab?
        Bring it back here (or press <code>Alt+Shift+G</code> on the page).
      </div>
      <button
        className="secondary"
        style={{ marginTop: 8 }}
        onClick={() => {
          chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
            const tab = tabs?.[0];
            if (!tab?.id) {
              setStatus({ type: "error", text: "No active tab found." });
              return;
            }
            chrome.tabs.sendMessage(
              tab.id,
              { type: "gga:showLauncher" },
              () => {
                if (chrome.runtime.lastError) {
                  setStatus({
                    type: "error",
                    text:
                      "Open a GitLab ticket page first, then click this button.",
                  });
                } else {
                  setStatus({ type: "ok", text: "Launcher shown on current tab." });
                }
              }
            );
          });
        }}
      >
        Show GGA on current tab
      </button>

      <StatusLine status={status} />
    </div>
  );
}
