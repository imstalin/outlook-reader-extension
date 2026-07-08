/* services/teams.service.js
 *
 * Service-worker / extension-page wrapper around the content script.
 * Provides a clean Promise API to:
 *   - find the active Microsoft Teams tab
 *   - ask the content script to capture the currently open conversation
 *   - ask the content script to insert (NOT send) a reply into the
 *     compose box
 *   - inject the content script on demand if it has not yet loaded
 *
 * Classic script. Attaches `globalThis.TeamsService`.
 *
 * Depends on: utils/constants.js
 */

(function attachTeamsService(scope) {
  'use strict';

  if (scope.TeamsService) return;

  const C = scope.TEAMS_AGENT_CONSTANTS;
  if (!C) {
    // eslint-disable-next-line no-console
    console.error('[TeamsAgent/teams-svc] constants missing');
    return;
  }

  const HOSTS = C.HOSTS;
  const MSG = C.MESSAGES;

  function isTeamsUrl(url) {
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
   * Find the most relevant Teams tab:
   *   1. Active tab in the current (focused) window if it's Teams.
   *   2. Most recently focused Teams tab in any window.
   */
  async function findTeamsTab() {
    const active = await queryTabs({ active: true, lastFocusedWindow: true });
    for (const t of active) {
      if (isTeamsUrl(t.url)) return t;
    }
    const all = await queryTabs({});
    const teamsTabs = all.filter((t) => isTeamsUrl(t.url));
    if (teamsTabs.length === 0) return null;
    teamsTabs.sort((a, b) => {
      if (a.active !== b.active) return a.active ? -1 : 1;
      return (b.lastAccessed || b.id || 0) - (a.lastAccessed || a.id || 0);
    });
    return teamsTabs[0];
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
   * Best-effort injection of the content script. No-ops if the
   * scripting permission is unavailable.
   */
  async function injectContentScript(tabId) {
    if (!chrome.scripting || !chrome.scripting.executeScript) return false;
    try {
      await chrome.scripting.executeScript({
        target: { tabId, allFrames: false },
        files: [
          'utils/constants.js',
          'utils/parser.js',
          'content/teams-reader.js'
        ]
      });
      return true;
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn('[TeamsAgent] inject failed:', err && err.message);
      return false;
    }
  }

  /**
   * Send a message to the content script. If the script isn't loaded
   * yet (first run, or Teams reloaded after the extension was
   * installed), inject it once and retry.
   */
  async function sendOrInject(tab, message, timeoutMs = 5000) {
    if (!tab || !tab.id) throw new Error('No Teams tab available.');
    if (!isTeamsUrl(tab.url)) throw new Error('Active tab is not a Teams page.');

    try {
      return await sendMessageToTab(tab.id, message, timeoutMs);
    } catch (err) {
      const injected = await injectContentScript(tab.id);
      if (!injected) throw err;
      await new Promise((r) => setTimeout(r, 500));
      return sendMessageToTab(tab.id, message, timeoutMs + 2000);
    }
  }

  async function captureFromTab(tab) {
    const res = await sendOrInject(tab, { type: MSG.CAPTURE_NOW }, 6000);
    return (res && res.conversation) || null;
  }

  async function captureActive() {
    const tab = await findTeamsTab();
    if (!tab) {
      throw new Error(
        'No Microsoft Teams tab found. Open Teams on the web (teams.microsoft.com) and try again.'
      );
    }
    return captureFromTab(tab);
  }

  /**
   * Ask the content script to drop a generated reply into the compose
   * box. Never auto-sends — the user must press Send.
   */
  async function insertReplyActive(text) {
    if (!text || !text.trim()) throw new Error('Reply text is empty.');
    const tab = await findTeamsTab();
    if (!tab) {
      throw new Error('No Microsoft Teams tab found.');
    }
    // Focus the Teams tab so the compose box receives the gesture.
    try {
      await chrome.windows.update(tab.windowId, { focused: true });
      await chrome.tabs.update(tab.id, { active: true });
    } catch (_) { /* not strictly required */ }

    const res = await sendOrInject(tab, { type: MSG.INSERT_REPLY, text }, 8000);
    if (!res || !res.ok) {
      throw new Error((res && res.error) || 'Failed to insert reply into Teams.');
    }
    return res;
  }

  scope.TeamsService = Object.freeze({
    isTeamsUrl,
    findTeamsTab,
    injectContentScript,
    captureFromTab,
    captureActive,
    insertReplyActive
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
