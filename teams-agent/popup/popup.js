/* popup/popup.js
 *
 * Popup script: lets the user configure OpenAI (key/model/base URL),
 * test the connection, open the side panel and trigger a one-shot
 * capture from the active Teams tab.
 *
 * Loaded as a CLASSIC script after constants.js, storage.service.js
 * and openai.service.js.
 */

(function popupMain() {
  'use strict';

  const C = globalThis.TEAMS_AGENT_CONSTANTS;
  const Storage = globalThis.StorageService;
  const OpenAI = globalThis.OpenAIService;

  if (!C || !Storage || !OpenAI) {
    document.body.innerHTML =
      '<p style="color:#d13438;padding:12px">Failed to load extension scripts.</p>';
    return;
  }

  const $ = (id) => document.getElementById(id);

  const els = {
    apiKey: $('apiKey'),
    model: $('model'),
    baseUrl: $('baseUrl'),
    saveBtn: $('saveBtn'),
    testBtn: $('testBtn'),
    clearKeyBtn: $('clearKeyBtn'),
    toggleKey: $('toggleKey'),
    status: $('status'),
    hostLine: $('hostLine'),
    openPanelBtn: $('openPanelBtn'),
    captureBtn: $('captureBtn'),
    exportJsonBtn: $('exportJsonBtn'),
    exportCsvBtn: $('exportCsvBtn'),
    version: $('version')
  };

  els.version.textContent = `v${C.VERSION}`;
  els.model.placeholder = C.OPENAI.DEFAULT_MODEL;
  els.baseUrl.placeholder = C.OPENAI.DEFAULT_BASE_URL;

  function setStatus(text, kind) {
    els.status.textContent = text || '';
    els.status.className = 'status' + (kind ? ' ' + kind : '');
  }

  function send(message) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(message, (res) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
          } else {
            resolve(res || { ok: false, error: 'No response' });
          }
        });
      } catch (e) { resolve({ ok: false, error: e.message }); }
    });
  }

  // -----------------------------------------------------------------
  // Bootstrap: load config + detect Teams tab
  // -----------------------------------------------------------------
  (async function init() {
    try {
      const cfg = await Storage.getOpenAIConfig();
      els.apiKey.value = cfg.apiKey || '';
      els.model.value = cfg.model || '';
      els.baseUrl.value = cfg.baseUrl && cfg.baseUrl !== C.OPENAI.DEFAULT_BASE_URL
        ? cfg.baseUrl : '';
    } catch (e) {
      setStatus(`Failed to load config: ${e.message}`, 'error');
    }

    try {
      const [tab] = await new Promise((r) =>
        chrome.tabs.query({ active: true, lastFocusedWindow: true }, r));
      if (tab && tab.url) {
        const host = new URL(tab.url).host;
        const isTeams = C.HOSTS.some((h) => host === h || host.endsWith('.' + h));
        els.hostLine.textContent = isTeams
          ? `Teams detected (${host})`
          : `Active tab: ${host}`;
        els.hostLine.style.color = isTeams ? 'var(--ok)' : 'var(--muted)';
      } else {
        els.hostLine.textContent = 'No active tab.';
      }
    } catch (_) {
      els.hostLine.textContent = '';
    }
  })();

  // -----------------------------------------------------------------
  // Handlers
  // -----------------------------------------------------------------

  els.toggleKey.addEventListener('click', () => {
    if (els.apiKey.type === 'password') {
      els.apiKey.type = 'text';
      els.toggleKey.textContent = 'Hide';
    } else {
      els.apiKey.type = 'password';
      els.toggleKey.textContent = 'Show';
    }
  });

  els.saveBtn.addEventListener('click', async () => {
    setStatus('Saving…');
    try {
      const key = els.apiKey.value.trim();
      if (key && !/^sk-[A-Za-z0-9_\-]+/.test(key)) {
        setStatus('Warning: key does not look like an OpenAI key (continuing).', 'warn');
      }
      await Storage.setOpenAIConfig({
        apiKey: key,
        model: els.model.value.trim() || C.OPENAI.DEFAULT_MODEL,
        baseUrl: els.baseUrl.value.trim() || C.OPENAI.DEFAULT_BASE_URL
      });
      setStatus('Saved.', 'ok');
    } catch (e) {
      setStatus(`Save failed: ${e.message}`, 'error');
    }
  });

  els.testBtn.addEventListener('click', async () => {
    setStatus('Contacting OpenAI…');
    try {
      const out = await OpenAI.testConnection();
      setStatus(`OK — model: ${out.model}`, 'ok');
    } catch (e) {
      setStatus(e.message, 'error');
    }
  });

  els.clearKeyBtn.addEventListener('click', async () => {
    try {
      await Storage.clearApiKey();
      els.apiKey.value = '';
      setStatus('API key cleared.', 'ok');
    } catch (e) {
      setStatus(`Clear failed: ${e.message}`, 'error');
    }
  });

  els.openPanelBtn.addEventListener('click', async () => {
    try {
      const [tab] = await new Promise((r) =>
        chrome.tabs.query({ active: true, lastFocusedWindow: true }, r));
      if (tab && chrome.sidePanel && chrome.sidePanel.open) {
        await chrome.sidePanel.open({ tabId: tab.id });
        window.close();
      } else {
        setStatus('Side panel API unavailable on this Chrome version.', 'error');
      }
    } catch (e) {
      setStatus(`Could not open side panel: ${e.message}`, 'error');
    }
  });

  els.captureBtn.addEventListener('click', async () => {
    setStatus('Capturing conversation…');
    const res = await send({ type: C.MESSAGES.REQUEST_CAPTURE });
    if (!res.ok) return setStatus(res.error || 'Capture failed.', 'error');
    if (!res.conversation) return setStatus('No conversation detected. Open one in Teams.', 'warn');
    const c = res.conversation;
    setStatus(`Captured: "${(c.title || '').slice(0, 40)}" (${c.messageCount} msgs)`, 'ok');
  });

  els.exportJsonBtn.addEventListener('click', async () => {
    setStatus('Exporting JSON…');
    const res = await send({ type: C.MESSAGES.EXPORT_JSON });
    setStatus(
      res.ok ? `Exported ${res.count} records (JSON).` : `Export failed: ${res.error}`,
      res.ok ? 'ok' : 'error'
    );
  });

  els.exportCsvBtn.addEventListener('click', async () => {
    setStatus('Exporting CSV…');
    const res = await send({ type: C.MESSAGES.EXPORT_CSV });
    setStatus(
      res.ok ? `Exported ${res.count} records (CSV).` : `Export failed: ${res.error}`,
      res.ok ? 'ok' : 'error'
    );
  });
})();
