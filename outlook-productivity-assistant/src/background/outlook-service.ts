import { OUTLOOK_HOSTS, MSG } from "../utils/constants";
import type { EmailThread } from "../types/thread";

function isOutlookUrl(url: string): boolean {
  try {
    const host = new URL(url).host;
    return OUTLOOK_HOSTS.some((h) => host === h || host.endsWith("." + h));
  } catch {
    return false;
  }
}

function queryTabs(query: chrome.tabs.QueryInfo): Promise<chrome.tabs.Tab[]> {
  return new Promise((resolve) => {
    chrome.tabs.query(query, (tabs) => resolve(tabs || []));
  });
}

export async function findOutlookTab(): Promise<chrome.tabs.Tab | null> {
  const active = await queryTabs({ active: true, lastFocusedWindow: true });
  for (const t of active) {
    if (t.url && isOutlookUrl(t.url)) return t;
  }
  const all = (await queryTabs({})).filter((t) => t.url && isOutlookUrl(t.url));
  if (all.length === 0) return null;
  all.sort((a, b) => (b.lastAccessed || b.id || 0) - (a.lastAccessed || a.id || 0));
  return all[0];
}

function sendMessageToTab<T>(
  tabId: number,
  message: unknown,
  timeoutMs = 7000
): Promise<T> {
  return new Promise((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      reject(new Error("Timed out waiting for Outlook content script."));
    }, timeoutMs);

    chrome.tabs.sendMessage(tabId, message, (response) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      const err = chrome.runtime.lastError;
      if (err) return reject(new Error(err.message));
      resolve(response as T);
    });
  });
}

async function injectContentScript(tabId: number): Promise<boolean> {
  if (!chrome.scripting?.executeScript) return false;
  try {
    await chrome.scripting.executeScript({
      target: { tabId, allFrames: false },
      files: ["content.js"],
    });
    return true;
  } catch {
    return false;
  }
}

export async function captureThreadFromTab(
  tab: chrome.tabs.Tab
): Promise<EmailThread | null> {
  if (!tab.id) throw new Error("Invalid tab");
  if (!tab.url || !isOutlookUrl(tab.url)) {
    throw new Error("Active tab is not an Outlook page.");
  }

  try {
    const res = await sendMessageToTab<{ ok: boolean; data: EmailThread | null }>(
      tab.id,
      { type: MSG.CAPTURE_THREAD }
    );
    return res?.data ?? null;
  } catch (err) {
    const injected = await injectContentScript(tab.id);
    if (!injected) throw err;
    await new Promise((r) => setTimeout(r, 500));
    const res2 = await sendMessageToTab<{ ok: boolean; data: EmailThread | null }>(
      tab.id,
      { type: MSG.CAPTURE_THREAD },
      10000
    );
    return res2?.data ?? null;
  }
}

export async function captureActiveThread(): Promise<EmailThread | null> {
  const tab = await findOutlookTab();
  if (!tab) {
    throw new Error(
      "No Outlook tab found. Open Outlook on the Web and select an email."
    );
  }
  return captureThreadFromTab(tab);
}

export async function insertReplyIntoOutlook(text: string) {
  const tab = await findOutlookTab();
  if (!tab?.id) throw new Error("No Outlook tab found.");
  return sendMessageToTab<{ ok: boolean; error?: string }>(tab.id, {
    type: MSG.INSERT_REPLY,
    payload: { text },
  });
}

export { isOutlookUrl };
