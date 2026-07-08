/* services/outlook.service.js
 *
 * Service-worker / extension-page wrapper around the content script.
 * Provides a clean Promise API to:
 *   - find the active Outlook tab
 *   - ask the content script to capture the currently open email
 *   - inject the content script on demand if it has not yet loaded
 *
 * Classic script. Attaches `globalThis.OutlookService`.
 *
 * Depends on: utils/constants.js
 */

(function attachOutlookService(scope) {
  'use strict';

  if (scope.OutlookService) return;

  const C = scope.OUTLOOK_AGENT_CONSTANTS;
  if (!C) {
    // eslint-disable-next-line no-console
    console.error('[OutlookAgent/outlook-svc] constants missing');
    return;
  }

  const HOSTS = C.HOSTS;
  const MSG = C.MESSAGES;

  function isOutlookUrl(url) {
    if (!url) return false;
    try {
      const host = new URL(url).host;
      return HOSTS.some((h) => host === h || host.endsWith('.' + h));
    } catch (_) {
      return false;
    }
  }

  function queryTabs(query) {
    return new Promise((resolve) => {
      try {
        chrome.tabs.query(query, (tabs) => resolve(tabs || []));
      } catch (_) { resolve([]); }
    });
  }

  /**
   * Find the most relevant Outlook tab:
   *  1. Active tab in the current (focused) window if it's Outlook.
   *  2. Most recently focused Outlook tab in any window.
   */
  async function findOutlookTab() {
    const active = await queryTabs({ active: true, lastFocusedWindow: true });
    for (const t of active) {
      if (isOutlookUrl(t.url)) return t;
    }
    const all = await queryTabs({});
    const outlookTabs = all.filter((t) => isOutlookUrl(t.url));
    if (outlookTabs.length === 0) return null;
    // Prefer active, then by last accessed (Chrome may not provide this
    // on every platform – fall back to tab id ordering).
    outlookTabs.sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      return (b.lastAccessed || b.id || 0) - (a.lastAccessed || a.id || 0);
    });
    return outlookTabs[0];
  }

  function sendMessageToTab(tabId, message, timeoutMs = 5000) {
    return new Promise((resolve, reject) => {
      let done = false;
      const timer = setTimeout(() => {
        if (done) return;
        done = true;
        reject(new Error('Timed out waiting for content script response.'));
      }, timeoutMs);

      try {
        chrome.tabs.sendMessage(tabId, message, (response) => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          const err = chrome.runtime.lastError;
          if (err) return reject(new Error(err.message));
          resolve(response);
        });
      } catch (e) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(e);
      }
    });
  }

  /**
   * Best-effort injection of the content script (constants + parser +
   * reader) into a tab. No-ops if scripting permission is unavailable.
   */
  async function injectContentScript(tabId) {
    if (!chrome.scripting || !chrome.scripting.executeScript) return false;
    try {
      await chrome.scripting.executeScript({
        target: { tabId, allFrames: false },
        files: [
          'utils/constants.js',
          'utils/parser.js',
          'content/outlook-reader.js'
        ]
      });
      return true;
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[OutlookAgent] inject failed:', err && err.message);
      return false;
    }
  }

  /**
   * Ask the content script in `tab` to capture the open email. If the
   * content script isn't loaded yet (first run, or Outlook reloaded
   * after the extension was installed), inject it and retry once.
   */
  async function captureFromTab(tab) {
    if (!tab || !tab.id) throw new Error('No Outlook tab available.');
    if (!isOutlookUrl(tab.url)) {
      throw new Error('Active tab is not an Outlook page.');
    }

    try {
      const res = await sendMessageToTab(tab.id, { type: MSG.CAPTURE_NOW });
      if (res && res.ok) return res.email || null;
    } catch (err) {
      // Most common failure: content script not yet present.
      const injected = await injectContentScript(tab.id);
      if (!injected) throw err;
      // Give the script a moment to install observers
      await new Promise((r) => setTimeout(r, 400));
      const res2 = await sendMessageToTab(tab.id, { type: MSG.CAPTURE_NOW }, 7000);
      return (res2 && res2.email) || null;
    }
    return null;
  }

  /**
   * High-level: locate the active Outlook tab and capture from it.
   */
  async function captureActive() {
    const tab = await findOutlookTab();
    if (!tab) {
      throw new Error(
        'No Outlook tab found. Open Outlook on the Web in another tab and try again.'
      );
    }
    return captureFromTab(tab);
  }

  scope.OutlookService = Object.freeze({
    isOutlookUrl,
    findOutlookTab,
    injectContentScript,
    captureFromTab,
    captureActive
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
