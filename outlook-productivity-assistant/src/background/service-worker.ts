import { analyzeThread, suggestGitLabIssue, suggestReply, testAI } from "./handlers/ai";
import {
  createGitLabIssue,
  testGitLabConnection,
} from "./handlers/gitlab";
import {
  broadcastThreadEvent,
  captureThread,
  enableSidePanelForOutlookTabs,
  getStoredThread,
  handleInsertReply,
  isOutlookUrl,
  MSG,
} from "./handlers/thread";
import { getSettings, setLastThread, setSettings } from "../services/storage";
import { logger } from "../utils/logger";
import { ensureHostPermission } from "../utils/permissions";
import type { ReplyTone } from "../types/analysis";
import type { EmailThread } from "../types/thread";

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  }
  enableSidePanelForOutlookTabs();
});

chrome.tabs.onUpdated.addListener((tabId, _info, tab) => {
  if (!tab?.url || !isOutlookUrl(tab.url)) return;
  if (!chrome.sidePanel?.setOptions) return;
  chrome.sidePanel
    .setOptions({ tabId, path: "sidepanel.html", enabled: true })
    .catch(() => {});
});

const handlers: Record<
  string,
  (payload: Record<string, unknown>) => Promise<unknown>
> = {
  ping: async () => ({ ts: Date.now() }),

  getSettings: async () => getSettings(),

  setSettings: async (payload) => {
    const partial = payload as Parameters<typeof setSettings>[0];
    if (partial.gitlab?.baseUrl) {
      await ensureHostPermission(partial.gitlab.baseUrl);
    }
    await setSettings(partial);
    return getSettings();
  },

  captureThread: async () => captureThread(),

  getLastThread: async () => getStoredThread(),

  analyzeThread: async () => {
    const thread = (await getStoredThread()) ?? (await captureThread());
    if (!thread) throw new Error("No email thread available. Open an email in Outlook.");
    return analyzeThread(thread);
  },

  suggestReply: async (payload) => {
    const thread = (await getStoredThread()) ?? (await captureThread());
    if (!thread) throw new Error("No email thread available.");
    return suggestReply(thread, (payload.tone as ReplyTone) || "concise");
  },

  insertReply: async (payload) => {
    const res = await handleInsertReply(String(payload.text || ""));
    if (!res.ok) throw new Error(res.error || "Insert failed");
    return res;
  },

  suggestGitLabIssue: async (payload) => {
    const thread = (await getStoredThread()) ?? (await captureThread());
    if (!thread) throw new Error("No email thread available.");
    return suggestGitLabIssue(thread, payload.analysis as Parameters<typeof suggestGitLabIssue>[1]);
  },

  createGitLabIssue: async (payload) =>
    createGitLabIssue(payload as Parameters<typeof createGitLabIssue>[0]),

  testGitLabConnection: async () => testGitLabConnection(),

  testAIConnection: async () => testAI(),
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return false;

  if (msg?.type === MSG.THREAD_CAPTURED && msg.payload) {
    setLastThread(msg.payload as EmailThread).catch(() => {});
    broadcastThreadEvent(msg);
    return false;
  }

  if (msg?.type === MSG.THREAD_CLEARED) {
    setLastThread(null).catch(() => {});
    broadcastThreadEvent(msg);
    return false;
  }

  const handler = handlers[msg?.type as string];
  if (!handler) {
    sendResponse({ ok: false, error: `Unknown message type: ${msg?.type}` });
    return false;
  }

  (async () => {
    try {
      const data = await handler(msg.payload || {});
      sendResponse({ ok: true, data });
    } catch (e) {
      const err = e instanceof Error ? e.message : String(e);
      logger.error(`handler "${msg.type}" failed:`, err);
      sendResponse({ ok: false, error: err });
    }
  })();

  return true;
});
