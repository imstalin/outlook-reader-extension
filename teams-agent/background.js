/* background.js — Manifest V3 service worker.
 *
 * Responsibilities
 *   - Boot & wire the side panel.
 *   - Route messages between content scripts, the side panel and the popup.
 *   - Persist the most recently captured conversation.
 *   - Orchestrate AI actions through OpenAIService and StorageService.
 *   - Bridge the side panel's REQUEST_INSERT_REPLY to the content script
 *     (the content script never auto-sends — the user must click Send).
 *
 * NOTE: This service worker is a CLASSIC script. We pull in our service
 * modules via importScripts(); using ES `import` would require
 * `"type": "module"` in the manifest and would block `importScripts`.
 */

'use strict';

try {
  importScripts(
    'utils/constants.js',
    'utils/parser.js',
    'services/storage.service.js',
    'services/teams.service.js',
    'services/openai.service.js',
    'services/export.service.js'
  );
} catch (err) {
  // eslint-disable-next-line no-console
  console.error('[TeamsAgent/bg] failed to importScripts', err);
}

const C = globalThis.TEAMS_AGENT_CONSTANTS;
const MSG = C && C.MESSAGES;

// -------------------------------------------------------------------
// Install / startup
// -------------------------------------------------------------------
chrome.runtime.onInstalled.addListener((details) => {
  // eslint-disable-next-line no-console
  console.log('[TeamsAgent] installed', details && details.reason);

  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: false })
      .catch(() => { /* unsupported on this Chrome version */ });
  }
});

// Ensure the side panel is enabled on every Teams tab the user visits.
if (chrome.tabs && chrome.tabs.onUpdated) {
  chrome.tabs.onUpdated.addListener((tabId, _info, tab) => {
    if (!tab || !tab.url) return;
    if (!globalThis.TeamsService || !globalThis.TeamsService.isTeamsUrl(tab.url)) return;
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
      void chrome.runtime.lastError; // panel may be closed
    });
  } catch (_) { /* ignore */ }
}

async function captureNow() {
  if (!globalThis.TeamsService) {
    throw new Error('Teams service not initialized.');
  }
  const conv = await globalThis.TeamsService.captureActive();
  if (conv && globalThis.StorageService) {
    await globalThis.StorageService.setLastConversation(conv);
    broadcast({ type: MSG.CONVERSATION_CAPTURED, payload: conv, source: 'background' });
  }
  return conv;
}

function requireConversation(conv) {
  if (!conv || !Array.isArray(conv.messages) || conv.messages.length === 0) {
    throw new Error('No conversation available. Open a chat or channel in Teams and capture it first.');
  }
}

/**
 * Run an AI action and merge the result into the processed-conversation
 * store so the side panel can re-render persisted results when the
 * user reopens the panel for the same conversation.
 */
async function runAi(action, conversation, extra) {
  requireConversation(conversation);
  const ai = globalThis.OpenAIService;
  const storage = globalThis.StorageService;
  if (!ai) throw new Error('OpenAI service not initialized.');

  let result;
  const patch = {
    conversationId: conversation.conversationId,
    title: conversation.title,
    conversation
  };

  switch (action) {
    case MSG.AI_SUMMARIZE:
      result = await ai.summarizeConversation(conversation);
      patch.summary = result;
      break;
    case MSG.AI_EXTRACT_ACTIONS:
      result = await ai.extractActionItems(conversation);
      patch.actions = result;
      break;
    case MSG.AI_DETECT_RISKS:
      result = await ai.detectRisks(conversation);
      patch.risks = result;
      break;
    case MSG.AI_GENERATE_REPLY: {
      const tone = (extra && extra.tone) || 'Professional';
      const instruction = (extra && extra.userInstruction) || '';
      const framework = (extra && extra.framework) || 'None';
      result = await ai.generateReply(conversation, tone, instruction, framework);
      const cacheKey = C.replyCacheKey(result.tone || tone, result.framework || framework);
      patch.generatedReplies = {
        [cacheKey]: {
          tone: result.tone || tone,
          framework: result.framework || framework,
          replyText: result.replyText,
          confidence: result.confidence,
          assumptions: result.assumptions,
          frameworkNotes: result.frameworkNotes || []
        }
      };
      break;
    }
    default:
      throw new Error(`Unknown AI action: ${action}`);
  }

  if (storage) {
    try { await storage.upsertProcessed(patch); }
    catch (e) {
      // eslint-disable-next-line no-console
      console.warn('[TeamsAgent/bg] persist failed', e);
    }
  }

  return result;
}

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
// Message router
// -------------------------------------------------------------------

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type || !MSG) return false;

  // ---- From content script: a new conversation was detected ----
  if (msg.type === MSG.CONVERSATION_CAPTURED) {
    (async () => {
      try {
        if (globalThis.StorageService) {
          await globalThis.StorageService.setLastConversation(msg.payload || null);
        }
        broadcast({
          type: MSG.CONVERSATION_CAPTURED,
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

  if (msg.type === MSG.CONVERSATION_CLEARED) {
    (async () => {
      try {
        if (globalThis.StorageService) await globalThis.StorageService.clearLastConversation();
        broadcast({ type: MSG.CONVERSATION_CLEARED, source: 'content' });
        sendResponse({ ok: true });
      } catch (e) { sendResponse({ ok: false, error: e.message }); }
    })();
    return true;
  }

  // ---- From side panel / popup ----
  switch (msg.type) {
    case MSG.GET_LAST_CONVERSATION:
      (async () => {
        try {
          const conv = globalThis.StorageService
            ? await globalThis.StorageService.getLastConversation()
            : null;
          sendResponse({ ok: true, conversation: conv });
        } catch (e) { sendResponse({ ok: false, error: e.message }); }
      })();
      return true;

    case MSG.REQUEST_CAPTURE:
      (async () => {
        try {
          const conv = await captureNow();
          sendResponse({ ok: true, conversation: conv });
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
      (async () => {
        try {
          const conv = msg.conversation || (globalThis.StorageService
            ? await globalThis.StorageService.getLastConversation()
            : null);
          const result = await runAi(msg.type, conv, msg);
          sendResponse({ ok: true, result });
        } catch (e) {
          sendResponse({ ok: false, error: e.message });
        }
      })();
      return true;

    case MSG.REQUEST_INSERT_REPLY:
      (async () => {
        try {
          if (!globalThis.TeamsService) {
            throw new Error('Teams service not initialized.');
          }
          const res = await globalThis.TeamsService.insertReplyActive(msg.text || '');
          sendResponse({ ok: true, result: res });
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
            ? await globalThis.StorageService.deleteProcessed(msg.conversationId)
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
