import { L as LIMITS, A as AI_DEFAULTS, S as STORAGE_KEYS } from "./constants-DINgXmfB.js";
import { s as safeLog, i as isCalendarTabUrl, d as detectSourceFromUrl } from "./urlDetection-C-sdKgEo.js";
import { M as MSG } from "./messages-BHZx8eeC.js";
const DEFAULTS = {
  ai: {
    apiKey: "",
    model: AI_DEFAULTS.model,
    baseUrl: AI_DEFAULTS.baseUrl,
    enabled: true
  },
  privacy: {
    enableCache: false,
    cacheTtlMinutes: LIMITS.cacheTtlMinutes,
    maskDescriptionsInLogs: true
  },
  schedule: {
    workDayStartMinutes: LIMITS.workDayStartMinutes,
    workDayEndMinutes: LIMITS.workDayEndMinutes,
    minFocusBlockMinutes: LIMITS.minFocusBlockMinutes
  },
  preferences: {
    defaultView: "daily",
    useMockData: false
  },
  gitlab: {
    baseUrl: "",
    token: "",
    defaultProjectId: ""
  }
};
function getLocal(key, fallback) {
  return new Promise((resolve) => {
    chrome.storage.local.get({ [key]: fallback }, (items) => {
      resolve(items[key]);
    });
  });
}
function setLocal(key, value) {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [key]: value }, () => resolve());
  });
}
async function getSettings() {
  const stored = await getLocal(STORAGE_KEYS.settings, {});
  return {
    ai: { ...DEFAULTS.ai, ...stored.ai },
    privacy: { ...DEFAULTS.privacy, ...stored.privacy },
    schedule: { ...DEFAULTS.schedule, ...stored.schedule },
    preferences: { ...DEFAULTS.preferences, ...stored.preferences },
    gitlab: { ...DEFAULTS.gitlab, ...stored.gitlab }
  };
}
async function setSettings(partial) {
  const current = await getSettings();
  const merged = {
    ai: { ...current.ai, ...partial.ai },
    privacy: { ...current.privacy, ...partial.privacy },
    schedule: { ...current.schedule, ...partial.schedule },
    preferences: { ...current.preferences, ...partial.preferences },
    gitlab: { ...current.gitlab, ...partial.gitlab }
  };
  await setLocal(STORAGE_KEYS.settings, merged);
  return merged;
}
async function getLastExtraction() {
  return getLocal(STORAGE_KEYS.lastExtraction, null);
}
async function setLastExtraction(data) {
  if (!data) {
    await setLocal(STORAGE_KEYS.lastExtraction, null);
    return;
  }
  await setLocal(STORAGE_KEYS.lastExtraction, data);
}
function meetingsToContext(meetings) {
  return meetings.map(
    (m) => `- ${m.title} | ${m.date} ${m.startTime}-${m.endTime}` + (m.organizer ? ` | Organizer: ${m.organizer}` : "") + (m.location ? ` | Location: ${m.location}` : "") + (m.description ? ` | Agenda: ${m.description.slice(0, 200)}` : " | No agenda")
  ).join("\n");
}
function promptForAction(req) {
  const ctx = meetingsToContext(req.meetings);
  switch (req.action) {
    case "summarize_day":
      return `Summarize this workday schedule in 3-5 bullet points. Highlight key meetings, gaps, and prep needs.

${ctx}`;
    case "summarize_week":
      return `Summarize this week's calendar. Note heavy days, recurring meetings, and focus opportunities.

${ctx}`;
    case "prepare_next_meeting": {
      const next = req.meetings.find((m) => m.id === req.targetMeetingId) || req.meetings[0];
      return `Help me prepare for this meeting. Suggest 3 discussion points and 2 questions.

Meeting: ${next?.title}
${meetingsToContext([next])}`;
    }
    case "draft_follow_up": {
      const target = req.meetings.find((m) => m.id === req.targetMeetingId) || req.meetings[0];
      return `Draft a brief professional follow-up email outline (not sent) for:
${target?.title}
${target?.description || "No description captured."}`;
    }
    case "identify_conflicts":
      return `List scheduling conflicts and overlapping meetings from this data. Be concise.

${ctx}`;
    case "suggest_focus_blocks":
      return `Suggest optimal focus blocks during work hours based on this schedule. Assume 8am-6pm work day.

${ctx}`;
    case "convert_to_gitlab_task": {
      const target = req.meetings.find((m) => m.id === req.targetMeetingId) || req.meetings[0];
      return `Convert this meeting into a GitLab issue draft (title, description, labels, checklist). Do not create it.

${meetingsToContext([target])}`;
    }
    default:
      return ctx;
  }
}
function offlineResponse(req) {
  switch (req.action) {
    case "summarize_day":
      return `Today: ${req.summary?.totalMeetings ?? 0} meetings, ${req.summary?.totalMeetingHours ?? 0}h total. Focus time: ${Math.round((req.summary?.availableFocusMinutes ?? 0) / 60)}h. Configure an AI API key in Settings for richer summaries.`;
    case "identify_conflicts":
      return req.summary?.conflicts.length ? req.summary.conflicts.map((c) => `Conflict: ${c.titles.join(" ↔ ")} (${c.overlapMinutes} min overlap)`).join("\n") : "No conflicts detected in extracted data.";
    default:
      return "Configure an OpenAI-compatible API key in Settings to use AI actions. Data stays local until you click an action.";
  }
}
async function runAiAction(req) {
  const settings = await getSettings();
  if (!settings.ai.enabled || !settings.ai.apiKey.trim()) {
    return {
      action: req.action,
      content: offlineResponse(req),
      generatedAt: (/* @__PURE__ */ new Date()).toISOString()
    };
  }
  const prompt = promptForAction(req);
  safeLog("AI request", { action: req.action, promptLength: prompt.length }, settings.privacy);
  const res = await fetch(`${settings.ai.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${settings.ai.apiKey}`
    },
    body: JSON.stringify({
      model: settings.ai.model,
      messages: [
        {
          role: "system",
          content: "You are a calendar productivity assistant. Use only the meeting data provided. Never invent meetings. Be concise."
        },
        { role: "user", content: prompt }
      ],
      temperature: 0.4
    })
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`AI request failed (${res.status}): ${errText.slice(0, 200)}`);
  }
  const json = await res.json();
  const content = json.choices?.[0]?.message?.content?.trim() || "No response from AI.";
  return {
    action: req.action,
    content,
    generatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function isCalendarUrl(url) {
  return isCalendarTabUrl(url);
}
function detectSource(url) {
  return detectSourceFromUrl(url);
}
async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}
async function scanActiveTab(manual = false) {
  const tab = await getActiveTab();
  if (!tab?.id || !tab.url) {
    throw new Error("No active tab found.");
  }
  if (!isCalendarUrl(tab.url)) {
    throw new Error(
      "Active tab is not Outlook or Teams Calendar. Open a calendar view and click Refresh."
    );
  }
  let response;
  try {
    response = await chrome.tabs.sendMessage(tab.id, {
      type: manual ? MSG.SCAN_VISIBLE : MSG.SCAN_CALENDAR,
      manual
    });
  } catch {
    throw new Error(
      "Could not reach calendar page. Reload the Outlook/Teams tab after installing the extension, then retry."
    );
  }
  const wrapped = response;
  if (!wrapped?.ok || !wrapped.data) {
    throw new Error(
      wrapped?.error || "Content script did not respond. Reload the calendar page and try again."
    );
  }
  await setLastExtraction(wrapped.data);
  return wrapped.data;
}
function enableSidePanelForTab(tabId) {
  if (!chrome.sidePanel?.setOptions) return;
  const path = chrome.runtime.getManifest().side_panel?.default_path;
  if (!path) return;
  chrome.sidePanel.setOptions({ tabId, path, enabled: true }).catch(() => {
  });
}
chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {
    });
  }
});
chrome.tabs.onUpdated.addListener((tabId, _info, tab) => {
  if (!tab?.url || !isCalendarUrl(tab.url)) return;
  enableSidePanelForTab(tabId);
});
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg?.type) return false;
  const reply = async () => {
    try {
      switch (msg.type) {
        case MSG.PING:
          return { ok: true, data: { ts: Date.now() } };
        case MSG.GET_SETTINGS:
          return { ok: true, data: await getSettings() };
        case MSG.SET_SETTINGS:
          return { ok: true, data: await setSettings(msg.payload || {}) };
        case MSG.GET_LAST_EXTRACTION:
          return { ok: true, data: await getLastExtraction() };
        case MSG.SCAN_CALENDAR:
        case MSG.SCAN_VISIBLE:
          return {
            ok: true,
            data: await scanActiveTab(msg.type === MSG.SCAN_VISIBLE || msg.manual)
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
              source: detectSource(url)
            }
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
          const result = await runAiAction(msg.payload);
          return { ok: true, data: result };
        }
        case MSG.CALENDAR_CAPTURED:
          await setLastExtraction(msg.payload);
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
//# sourceMappingURL=background.ts-D6clKEM3.js.map
