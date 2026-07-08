import type { AppSettings } from "../types/messages";
import { LIMITS, OPENAI_DEFAULTS, STORAGE_KEYS } from "../utils/constants";
import type { EmailThread } from "../types/thread";
import type { ThreadAnalysis } from "../types/analysis";

const DEFAULTS: AppSettings = {
  openai: {
    apiKey: "",
    model: OPENAI_DEFAULTS.model,
    baseUrl: OPENAI_DEFAULTS.baseUrl,
    enabled: true,
  },
  gitlab: {
    baseUrl: "",
    token: "",
    defaultProjectId: "",
  },
  preferences: {
    defaultReplyTone: "concise",
    defaultTab: "brief",
  },
};

function getLocal<T>(key: string, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    chrome.storage.local.get({ [key]: fallback }, (items) => {
      resolve(items[key] as T);
    });
  });
}

function setLocal(key: string, value: unknown): Promise<void> {
  return new Promise((resolve) => {
    chrome.storage.local.set({ [key]: value }, () => resolve());
  });
}

export async function getSettings(): Promise<AppSettings> {
  const stored = await getLocal<Partial<AppSettings>>(STORAGE_KEYS.settings, {});
  return {
    openai: { ...DEFAULTS.openai, ...stored.openai },
    gitlab: { ...DEFAULTS.gitlab, ...stored.gitlab },
    preferences: { ...DEFAULTS.preferences, ...stored.preferences },
  };
}

export async function setSettings(partial: Partial<AppSettings>): Promise<void> {
  const current = await getSettings();
  const merged: AppSettings = {
    openai: { ...current.openai, ...partial.openai },
    gitlab: { ...current.gitlab, ...partial.gitlab },
    preferences: { ...current.preferences, ...partial.preferences },
  };
  await setLocal(STORAGE_KEYS.settings, merged);
}

export async function getLastThread(): Promise<EmailThread | null> {
  return getLocal<EmailThread | null>(STORAGE_KEYS.lastThread, null);
}

export async function setLastThread(thread: EmailThread | null): Promise<void> {
  await setLocal(STORAGE_KEYS.lastThread, thread);
  if (!thread) return;
  const history = await getLocal<EmailThread[]>(STORAGE_KEYS.threadHistory, []);
  const filtered = history.filter((t) => t.threadId !== thread.threadId);
  filtered.unshift(thread);
  await setLocal(
    STORAGE_KEYS.threadHistory,
    filtered.slice(0, LIMITS.maxThreadHistory)
  );
}

interface AnalysisCacheEntry {
  analysis: ThreadAnalysis;
  ts: number;
}

export async function getCachedAnalysis(
  threadId: string
): Promise<ThreadAnalysis | null> {
  const cache = await getLocal<Record<string, AnalysisCacheEntry>>(
    STORAGE_KEYS.analysisCache,
    {}
  );
  const entry = cache[threadId];
  if (!entry) return null;
  if (Date.now() - entry.ts > 24 * 60 * 60 * 1000) return null;
  return entry.analysis;
}

export async function setCachedAnalysis(
  threadId: string,
  analysis: ThreadAnalysis
): Promise<void> {
  const cache = await getLocal<Record<string, AnalysisCacheEntry>>(
    STORAGE_KEYS.analysisCache,
    {}
  );
  cache[threadId] = { analysis, ts: Date.now() };
  await setLocal(STORAGE_KEYS.analysisCache, cache);
}

export { DEFAULTS as SETTINGS_DEFAULTS };
