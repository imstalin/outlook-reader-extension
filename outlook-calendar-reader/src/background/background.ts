import { runAiAction } from "../services/aiSummaryService";
import {
  getLastExtraction,
  getSettings,
  setLastExtraction,
  setSettings,
} from "../services/settingsStorage";
import type { AiRequest, ExtractionResult } from "../types/calendar";
import type { ActiveTabInfo, BackgroundResponse } from "../types/messages";
import { MSG } from "../types/messages";
import { isCalendarTabUrl, detectSourceFromUrl } from "../utils/urlDetection";
import { safeLog } from "../utils/logger";

function isCalendarUrl(url: string): boolean {
  return isCalendarTabUrl(url);
}

function detectSource(url: string): ActiveTabInfo["source"] {
  return detectSourceFromUrl(url);
}

async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function scanActiveTab(manual = false): Promise<ExtractionResult> {
  const tab = await getActiveTab();
  if (!tab?.id || !tab.url) {
    throw new Error("No active tab found.");
  }
  if (!isCalendarUrl(tab.url)) {
    throw new Error(
      "Active tab is not Outlook or Teams Calendar. Open a calendar view and click Refresh."
    );
  }

  let response: BackgroundResponse<ExtractionResult>;
  try {
    response = await chrome.tabs.sendMessage(tab.id, {
      type: manual ? MSG.SCAN_VISIBLE : MSG.SCAN_CALENDAR,
      manual,
    });
  } catch {
    throw new Error(
      "Could not reach calendar page. Reload the Outlook/Teams tab after installing the extension, then retry."
    );
  }

  const wrapped = response;
  if (!wrapped?.ok || !wrapped.data) {
    throw new Error(
      wrapped?.error ||
        "Content script did not respond. Reload the calendar page and try again."
    );
  }

  await setLastExtraction(wrapped.data);
  return wrapped.data;
}

function enableSidePanelForTab(tabId: number) {
  if (!chrome.sidePanel?.setOptions) return;
  const path = chrome.runtime.getManifest().side_panel?.default_path;
  if (!path) return;
  chrome.sidePanel.setOptions({ tabId, path, enabled: true }).catch(() => {});
}

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});
  }
});

chrome.tabs.onUpdated.addListener((tabId, _info, tab) => {
  if (!tab?.url || !isCalendarUrl(tab.url)) return;
  enableSidePanelForTab(tabId);
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg?.type) return false;

  const reply = async (): Promise<BackgroundResponse> => {
    try {
      switch (msg.type) {
        case MSG.PING:
          return { ok: true, data: { ts: Date.now() } };

        case MSG.GET_SETTINGS:
          return { ok: true, data: await getSettings() };

        case MSG.SET_SETTINGS:
          return { ok: true, data: await setSettings(msg.payload || {}) };

        case MSG.GET_LAST_EXTRACTION:
          return { ok: true, data: await getLastExtraction<ExtractionResult>() };

        case MSG.SCAN_CALENDAR:
        case MSG.SCAN_VISIBLE:
          return {
            ok: true,
            data: await scanActiveTab(msg.type === MSG.SCAN_VISIBLE || msg.manual),
          };

        case MSG.GET_ACTIVE_TAB_INFO: {
          const tab = await getActiveTab();
          const url = tab?.url || "";
          return {
            ok: true,
            data: {
              url,
              title: tab?.title || "",
              isCalendarPage: isCalendarUrl(url),
              source: detectSource(url),
            } satisfies ActiveTabInfo,
          };
        }

        case MSG.OPEN_MEETING_URL: {
          const url = String(msg.payload?.url || "");
          if (url) await chrome.tabs.create({ url });
          return { ok: true };
        }

        case MSG.AI_ACTION: {
          const settings = await getSettings();
          safeLog("AI action triggered", msg.payload?.action, settings.privacy);
          const result = await runAiAction(msg.payload as AiRequest);
          return { ok: true, data: result };
        }

        case MSG.CALENDAR_CAPTURED:
          await setLastExtraction(msg.payload as ExtractionResult);
          return { ok: true };

        default:
          return { ok: false, error: `Unknown message: ${msg.type}` };
      }
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  void reply().then(sendResponse);
  return true;
});