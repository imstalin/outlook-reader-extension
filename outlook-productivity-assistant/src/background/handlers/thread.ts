import {
  captureActiveThread,
  findOutlookTab,
  insertReplyIntoOutlook,
  isOutlookUrl,
} from "../outlook-service";
import { getLastThread, setLastThread } from "../../services/storage";
import type { EmailThread } from "../../types/thread";
import { MSG } from "../../utils/constants";

export async function captureThread(): Promise<EmailThread | null> {
  const thread = await captureActiveThread();
  if (thread) await setLastThread(thread);
  return thread;
}

export async function getStoredThread(): Promise<EmailThread | null> {
  return getLastThread();
}

export async function handleInsertReply(text: string) {
  return insertReplyIntoOutlook(text);
}

export function broadcastThreadEvent(message: unknown) {
  try {
    chrome.runtime.sendMessage(message, () => void chrome.runtime.lastError);
  } catch {
    /* ignore */
  }
}

export async function enableSidePanelForOutlookTabs() {
  if (!chrome.sidePanel?.setOptions) return;
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (tab.id && tab.url && isOutlookUrl(tab.url)) {
      chrome.sidePanel
        .setOptions({
          tabId: tab.id,
          path: "sidepanel.html",
          enabled: true,
        })
        .catch(() => {});
    }
  }
}

export { findOutlookTab, isOutlookUrl, MSG };
