import type { AppSettings } from "../types/calendar";
import type { SettingsUpdate } from "../types/settings";
import { AI_DEFAULTS, LIMITS, STORAGE_KEYS } from "../utils/constants";

const DEFAULTS: AppSettings = {
  ai: {
    apiKey: "",
    model: AI_DEFAULTS.model,
    baseUrl: AI_DEFAULTS.baseUrl,
    enabled: true,
  },
  privacy: {
    enableCache: false,
    cacheTtlMinutes: LIMITS.cacheTtlMinutes,
    maskDescriptionsInLogs: true,
  },
  schedule: {
    workDayStartMinutes: LIMITS.workDayStartMinutes,
    workDayEndMinutes: LIMITS.workDayEndMinutes,
    minFocusBlockMinutes: LIMITS.minFocusBlockMinutes,
  },
  preferences: {
    defaultView: "daily",
    useMockData: false,
  },
  gitlab: {
    baseUrl: "",
    token: "",
    defaultProjectId: "",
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
    ai: { ...DEFAULTS.ai, ...stored.ai },
    privacy: { ...DEFAULTS.privacy, ...stored.privacy },
    schedule: { ...DEFAULTS.schedule, ...stored.schedule },
    preferences: { ...DEFAULTS.preferences, ...stored.preferences },
    gitlab: { ...DEFAULTS.gitlab!, ...stored.gitlab },
  };
}

export async function setSettings(partial: SettingsUpdate): Promise<AppSettings> {
  const current = await getSettings();
  const merged: AppSettings = {
    ai: { ...current.ai, ...partial.ai },
    privacy: { ...current.privacy, ...partial.privacy },
    schedule: { ...current.schedule, ...partial.schedule },
    preferences: { ...current.preferences, ...partial.preferences },
    gitlab: { ...current.gitlab!, ...partial.gitlab },
  };
  await setLocal(STORAGE_KEYS.settings, merged);
  return merged;
}

export async function getLastExtraction<T>(): Promise<T | null> {
  return getLocal<T | null>(STORAGE_KEYS.lastExtraction, null);
}

export async function setLastExtraction<T>(data: T | null): Promise<void> {
  if (!data) {
    await setLocal(STORAGE_KEYS.lastExtraction, null);
    return;
  }
  await setLocal(STORAGE_KEYS.lastExtraction, data);
}

export { DEFAULTS as SETTINGS_DEFAULTS };
