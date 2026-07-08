import { useEffect, useState } from "react";
import type { AppSettings } from "../types/messages";
import { bg } from "../sidepanel/bridge";
import { openSidePanelInCurrentWindow } from "../utils/open-side-panel";

export function Settings() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    bg<AppSettings>("getSettings").then(setSettings).catch(() => {});
  }, []);

  function patch(partial: Partial<AppSettings>) {
    if (!settings) return;
    setSettings({
      openai: { ...settings.openai, ...partial.openai },
      gitlab: { ...settings.gitlab, ...partial.gitlab },
      preferences: { ...settings.preferences, ...partial.preferences },
    });
  }

  async function save() {
    if (!settings) return;
    setError(null);
    setStatus(null);
    try {
      await bg("setSettings", settings as unknown as Record<string, unknown>);
      setStatus("Saved.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function testAI() {
    setError(null);
    try {
      await bg("testAIConnection");
      setStatus("OpenAI connection OK.");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  async function testGitLab() {
    setError(null);
    try {
      const u = await bg<{ username: string; name: string }>("testGitLabConnection");
      setStatus(`GitLab OK — ${u.name} (@${u.username})`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }

  function openPanel() {
    setError(null);
    openSidePanelInCurrentWindow(setError);
  }

  if (!settings) return <p className="muted">Loading…</p>;

  return (
    <div className="popup">
      <h1>OPA Settings</h1>

      <section>
        <h2>OpenAI</h2>
        <label>
          API key
          <input
            type="password"
            value={settings.openai.apiKey}
            onChange={(e) => patch({ openai: { apiKey: e.target.value } })}
            placeholder="sk-…"
          />
        </label>
        <label>
          Model
          <input
            value={settings.openai.model}
            onChange={(e) => patch({ openai: { model: e.target.value } })}
          />
        </label>
        <label>
          Base URL
          <input
            value={settings.openai.baseUrl}
            onChange={(e) => patch({ openai: { baseUrl: e.target.value } })}
          />
        </label>
        <button type="button" onClick={testAI}>Test OpenAI</button>
      </section>

      <section>
        <h2>GitLab</h2>
        <label>
          Base URL
          <input
            value={settings.gitlab.baseUrl}
            onChange={(e) => patch({ gitlab: { baseUrl: e.target.value } })}
            placeholder="https://gitlab.com"
          />
        </label>
        <label>
          Personal access token
          <input
            type="password"
            value={settings.gitlab.token}
            onChange={(e) => patch({ gitlab: { token: e.target.value } })}
          />
        </label>
        <label>
          Default project ID / path
          <input
            value={settings.gitlab.defaultProjectId}
            onChange={(e) => patch({ gitlab: { defaultProjectId: e.target.value } })}
            placeholder="group/project"
          />
        </label>
        <button type="button" onClick={testGitLab}>Test GitLab</button>
      </section>

      <div className="actions">
        <button type="button" className="primary" onClick={save}>Save</button>
        <button type="button" onClick={openPanel}>Open side panel</button>
      </div>

      {status && <p className="ok">{status}</p>}
      {error && <p className="err">{error}</p>}
    </div>
  );
}
