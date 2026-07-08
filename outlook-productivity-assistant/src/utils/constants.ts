export const OUTLOOK_HOSTS = [
  "outlook.office.com",
  "outlook.office365.com",
  "outlook.live.com",
  "outlook.com",
  "outlook.cloud.microsoft",
] as const;

export const MSG = {
  CAPTURE_THREAD: "CAPTURE_THREAD",
  INSERT_REPLY: "INSERT_REPLY",
  THREAD_CAPTURED: "THREAD_CAPTURED",
  THREAD_CLEARED: "THREAD_CLEARED",
} as const;

export const OPENAI_DEFAULTS = {
  model: "gpt-4o-mini",
  baseUrl: "https://api.openai.com/v1",
  maxBodyChars: 12000,
  timeoutMs: 60_000,
} as const;

export const REPLY_TONES = [
  "concise",
  "polite",
  "assertive",
  "technical",
  "management_update",
  "follow_up_reminder",
] as const;

export const LIMITS = {
  maxThreadHistory: 100,
  maxBodyChars: 60_000,
} as const;

export const STORAGE_KEYS = {
  settings: "opa_settings",
  lastThread: "opa_last_thread",
  threadHistory: "opa_thread_history",
  analysisCache: "opa_analysis_cache",
} as const;
