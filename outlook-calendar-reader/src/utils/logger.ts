import type { AppSettings } from "../types/calendar";

const SENSITIVE_KEYS = ["description", "body", "agenda", "attendees"];

export function maskSensitive(text: string, enabled = true): string {
  if (!enabled || !text) return text;
  if (text.length <= 8) return "***";
  return `${text.slice(0, 4)}…${text.slice(-2)} (${text.length} chars)`;
}

export function safeLog(
  label: string,
  data: unknown,
  settings?: Pick<AppSettings["privacy"], "maskDescriptionsInLogs">
): void {
  const mask = settings?.maskDescriptionsInLogs ?? true;
  if (!mask) {
    console.debug(`[OCR] ${label}`, data);
    return;
  }
  if (typeof data === "string") {
    console.debug(`[OCR] ${label}`, maskSensitive(data, true));
    return;
  }
  if (data && typeof data === "object") {
    const redacted = redactObject(data as Record<string, unknown>);
    console.debug(`[OCR] ${label}`, redacted);
    return;
  }
  console.debug(`[OCR] ${label}`, data);
}

function redactObject(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.some((k) => key.toLowerCase().includes(k))) {
      out[key] =
        typeof value === "string"
          ? maskSensitive(value)
          : Array.isArray(value)
            ? `[${value.length} items]`
            : "***";
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      out[key] = redactObject(value as Record<string, unknown>);
    } else {
      out[key] = value;
    }
  }
  return out;
}

export function stripQuery(url: string): string {
  try {
    const u = new URL(url);
    u.search = "";
    u.hash = "";
    return u.toString();
  } catch {
    return url;
  }
}

export function fastHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
