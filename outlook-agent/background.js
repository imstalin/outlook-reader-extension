/* background.js — Manifest V3 service worker.
 *
 * Responsibilities
 *   - Boot & wire the side panel.
 *   - Route messages between content scripts, the side panel and the popup.
 *   - Persist the most recently captured email.
 *   - Orchestrate AI actions through OpenAIService and StorageService.
 *
 * NOTE: This service worker is a CLASSIC script. We pull in our service
 * modules via importScripts(); ES `import` would require
 * `"type": "module"` in the manifest and would block `importScripts`.
 */

'use strict';

try {
  importScripts(
    'utils/constants.js',
    'utils/parser.js',
    'services/storage.service.js',
    'services/outlook.service.js',
    'services/openai.service.js',
    'services/export.service.js'
  );
} catch (err) {
  // eslint-disable-next-line no-console
  console.error('[OutlookAgent/bg] failed to importScripts', err);
}

const C = globalThis.OUTLOOK_AGENT_CONSTANTS;
const MSG = C && C.MESSAGES;

// -------------------------------------------------------------------
// Install / startup
// -------------------------------------------------------------------
chrome.runtime.onInstalled.addListener((details) => {
  // eslint-disable-next-line no-console
  console.log('[OutlookAgent] installed', details && details.reason);

  // Allow the action button to open the side panel on click in any tab.
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: false })
      .catch(() => { /* unsupported on this Chrome version */ });
  }
});

// Ensure the side panel is enabled on every Outlook tab the user visits.
if (chrome.tabs && chrome.tabs.onUpdated) {
  chrome.tabs.onUpdated.addListener((tabId, _info, tab) => {
    if (!tab || !tab.url) return;
    if (!globalThis.OutlookService || !globalThis.OutlookService.isOutlookUrl(tab.url)) return;
    if (!chrome.sidePanel || !chrome.sidePanel.setOptions) return;
    chrome.sidePanel.setOptions({
      tabId,
      path: 'sidepanel/sidepanel.html',
      enabled: true
    }).catch(() => { /* ignore */ });
  });
}

// -------------------------------------------------------------------
// Helpers
// -------------------------------------------------------------------

function broadcast(message) {
  // Send to extension pages (side panel, popup). Content scripts ignore.
  try {
    chrome.runtime.sendMessage(message, () => {
      // No-op error handler – the panel may be closed.
      void chrome.runtime.lastError;
    });
  } catch (_) { /* ignore */ }
}

async function captureNow() {
  if (!globalThis.OutlookService) {
    throw new Error('Outlook service not initialized.');
  }
  const email = await globalThis.OutlookService.captureActive();
  if (email && globalThis.StorageService) {
    await globalThis.StorageService.setLastEmail(email);
    broadcast({ type: MSG.EMAIL_CAPTURED, payload: email, source: 'background' });
  }
  return email;
}

function requireEmail(email) {
  if (!email || (!email.bodyText && !email.subject)) {
    throw new Error('No email available. Open an email in Outlook and capture it first.');
  }
}

/**
 * Run an AI action and merge the result into the processed-emails store.
 */
async function runAi(action, email, extra) {
  requireEmail(email);
  const ai = globalThis.OpenAIService;
  const storage = globalThis.StorageService;
  if (!ai) throw new Error('OpenAI service not initialized.');

  let result;
  let patch = { emailId: email.messageId, email };

  switch (action) {
    case MSG.AI_SUMMARIZE:
      result = await ai.summarize(email);
      patch.summary = result;
      break;
    case MSG.AI_EXTRACT_ACTIONS:
      result = await ai.extractActions(email);
      patch.actions = result;
      break;
    case MSG.AI_DETECT_RISKS:
      result = await ai.detectRisks(email);
      patch.risks = result;
      break;
    case MSG.AI_GENERATE_REPLY: {
      const tone = (extra && extra.tone) || 'Professional';
      result = await ai.generateReply(email, tone);
      patch.replies = { [result.tone]: result.body };
      break;
    }
    case MSG.AI_CATEGORIZE:
      result = await ai.categorize(email);
      patch.category = result;
      break;
    case MSG.AI_SENTIMENT:
      result = await ai.detectSentiment(email);
      patch.sentiment = result;
      break;
    default:
      throw new Error(`Unknown AI action: ${action}`);
  }

  if (storage) {
    try { await storage.upsertProcessed(patch); }
    catch (e) { /* eslint-disable-next-line no-console */ console.warn('[OutlookAgent/bg] persist failed', e); }
  }

  return result;
}

// -------------------------------------------------------------------
// Message router
// -------------------------------------------------------------------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type || !MSG) return false;

  // ---- From content script: a new email was detected ----
  if (msg.type === MSG.EMAIL_CAPTURED) {
    (async () => {
      try {
        if (globalThis.StorageService) {
          await globalThis.StorageService.setLastEmail(msg.payload || null);
        }
        broadcast({
          type: MSG.EMAIL_CAPTURED,
          payload: msg.payload || null,
          source: 'content',
          tabId: sender && sender.tab && sender.tab.id
        });
        sendResponse({ ok: true });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
    })();
    return true;
  }

  if (msg.type === MSG.EMAIL_CLEARED) {
    (async () => {
      try {
        if (globalThis.StorageService) await globalThis.StorageService.clearLastEmail();
        broadcast({ type: MSG.EMAIL_CLEARED, source: 'content' });
        sendResponse({ ok: true });
      } catch (e) { sendResponse({ ok: false, error: e.message }); }
    })();
    return true;
  }

  // ---- From side panel / popup ----
  switch (msg.type) {
    case MSG.GET_LAST_EMAIL:
      (async () => {
        try {
          const email = globalThis.StorageService
            ? await globalThis.StorageService.getLastEmail()
            : null;
          sendResponse({ ok: true, email });
        } catch (e) { sendResponse({ ok: false, error: e.message }); }
      })();
      return true;

    case MSG.REQUEST_CAPTURE:
      (async () => {
        try {
          const email = await captureNow();
          sendResponse({ ok: true, email });
        } catch (e) { sendResponse({ ok: false, error: e.message }); }
      })();
      return true;

    case MSG.OPEN_SIDE_PANEL:
      (async () => {
        try {
          const tab = (sender && sender.tab) || await getActiveTab();
          if (tab && chrome.sidePanel && chrome.sidePanel.open) {
            await chrome.sidePanel.open({ tabId: tab.id });
          }
          sendResponse({ ok: true });
        } catch (e) { sendResponse({ ok: false, error: e.message }); }
      })();
      return true;

    case MSG.AI_SUMMARIZE:
    case MSG.AI_EXTRACT_ACTIONS:
    case MSG.AI_DETECT_RISKS:
    case MSG.AI_GENERATE_REPLY:
    case MSG.AI_CATEGORIZE:
    case MSG.AI_SENTIMENT:
      (async () => {
        try {
          const email = msg.email || (globalThis.StorageService
            ? await globalThis.StorageService.getLastEmail()
            : null);
          const result = await runAi(msg.type, email, msg);
          sendResponse({ ok: true, result });
        } catch (e) {
          sendResponse({ ok: false, error: e.message });
        }
      })();
      return true;

    case MSG.LIST_PROCESSED:
      (async () => {
        try {
          const list = globalThis.StorageService
            ? await globalThis.StorageService.listProcessed() : [];
          sendResponse({ ok: true, list });
        } catch (e) { sendResponse({ ok: false, error: e.message }); }
      })();
      return true;

    case MSG.DELETE_PROCESSED:
      (async () => {
        try {
          const count = globalThis.StorageService
            ? await globalThis.StorageService.deleteProcessed(msg.emailId)
            : 0;
          sendResponse({ ok: true, count });
        } catch (e) { sendResponse({ ok: false, error: e.message }); }
      })();
      return true;

    case MSG.CLEAR_PROCESSED:
      (async () => {
        try {
          if (globalThis.StorageService) await globalThis.StorageService.clearProcessed();
          sendResponse({ ok: true });
        } catch (e) { sendResponse({ ok: false, error: e.message }); }
      })();
      return true;

    case MSG.EXPORT_JSON:
      (async () => {
        try {
          const list = globalThis.StorageService
            ? await globalThis.StorageService.listProcessed() : [];
          const id = await globalThis.ExportService.exportJson(list);
          sendResponse({ ok: true, downloadId: id, count: list.length });
        } catch (e) { sendResponse({ ok: false, error: e.message }); }
      })();
      return true;

    case MSG.EXPORT_CSV:
      (async () => {
        try {
          const list = globalThis.StorageService
            ? await globalThis.StorageService.listProcessed() : [];
          const id = await globalThis.ExportService.exportCsv(list);
          sendResponse({ ok: true, downloadId: id, count: list.length });
        } catch (e) { sendResponse({ ok: false, error: e.message }); }
      })();
      return true;

    default:
      return false;
  }
});

function getActiveTab() {
  return new Promise((resolve) => {
    try {
      chrome.tabs.query({ active: true, lastFocusedWindow: true }, (tabs) => {
        resolve(tabs && tabs[0] ? tabs[0] : null);
      });
    } catch (_) { resolve(null); }
  });
}

// -------------------------------------------------------------------
// Action button: open the side panel for the current tab.
// (We keep openPanelOnActionClick disabled so we can run our own logic
//  and also allow the popup to render its quick controls.)
// -------------------------------------------------------------------
if (chrome.action && chrome.action.onClicked) {
  chrome.action.onClicked.addListener(async (tab) => {
    if (!tab || !tab.id) return;
    if (chrome.sidePanel && chrome.sidePanel.open) {
      try { await chrome.sidePanel.open({ tabId: tab.id }); }
      catch (_) { /* user gesture lost */ }
    }
  });
}
