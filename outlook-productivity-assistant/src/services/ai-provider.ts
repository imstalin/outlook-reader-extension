import type { EmailThread } from "../types/thread";
import { OPENAI_DEFAULTS } from "../utils/constants";
import {
  extractEmailAddress,
  fastHash,
  htmlToPlainText,
  normalizeWhitespace,
  truncate,
} from "../utils/dom";

export function compactThread(thread: EmailThread): string {
  const lines = thread.messages.map((m, i) => {
    const to = m.to.map((p) => p.email || p.name).join(", ");
    const body = truncate(m.bodyText, 2000);
    return [
      `[${i + 1}] ${m.sentAt ?? "?"} | From: ${m.sender.name} <${m.sender.email}>`,
      to ? `To: ${to}` : "",
      body,
    ]
      .filter(Boolean)
      .join("\n");
  });
  return [
    `Subject: ${thread.subject}`,
    `Messages: ${thread.messages.length}`,
    "",
    lines.join("\n---\n"),
  ].join("\n");
}

export function safeParseJson<T>(text: string, fallback: T): T {
  if (typeof text !== "string") return fallback;
  let s = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/i, "").trim();
  const objMatch = s.match(/[{\[][\s\S]*[}\]]/);
  if (objMatch) s = objMatch[0];
  try {
    return JSON.parse(s) as T;
  } catch {
    return fallback;
  }
}

export async function chatCompletion(opts: {
  apiKey: string;
  baseUrl: string;
  model: string;
  messages: Array<{ role: string; content: string }>;
  jsonMode?: boolean;
  temperature?: number;
}): Promise<string> {
  const url = opts.baseUrl.replace(/\/+$/, "") + "/chat/completions";
  const body: Record<string, unknown> = {
    model: opts.model,
    messages: opts.messages,
    temperature: opts.temperature ?? 0.3,
  };
  if (opts.jsonMode) body.response_format = { type: "json_object" };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), OPENAI_DEFAULTS.timeoutMs);

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${opts.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      let detail = "";
      try {
        const j = (await res.json()) as { error?: { message?: string } };
        detail = j?.error?.message || "";
      } catch {
        detail = await res.text().catch(() => "");
      }
      throw new Error(`OpenAI ${res.status}: ${detail || res.statusText}`);
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = json?.choices?.[0]?.message?.content;
    if (typeof content !== "string") throw new Error("OpenAI response missing content");
    return content;
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error("AI request timed out");
    }
    throw err;
  }
}

export async function testAIConnection(cfg: {
  apiKey: string;
  baseUrl: string;
}): Promise<{ ok: true }> {
  if (!cfg.apiKey) throw new Error("OpenAI API key not configured");
  const url = cfg.baseUrl.replace(/\/+$/, "") + "/models";
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${cfg.apiKey}` },
  });
  if (!res.ok) throw new Error(`OpenAI returned ${res.status}`);
  return { ok: true };
}

export function hashThread(subject: string, messages: { sender: { email: string }; sentAt: string | null; bodyText: string }[]): string {
  const sig = [
    subject,
    ...messages.map((m) => `${m.sender.email}|${m.sentAt}|${m.bodyText.slice(0, 200)}`),
  ].join("\n");
  return `thread-${fastHash(sig)}`;
}

export function stripQuery(url: string): string {
  try {
    const u = new URL(url);
    return `${u.origin}${u.pathname}`;
  } catch {
    return url;
  }
}

export function parseSenderFromScope(scope: Element) {
  const nameEl = scope.querySelector('span[automationid="SenderPersonaName"], button[aria-label*="From"] span');
  const emailEl = scope.querySelector('span[automationid="SenderSmtpAddress"], a[href^="mailto:"]');
  let name = (nameEl?.textContent || "").trim();
  let email = "";
  if (emailEl) {
    email = extractEmailAddress(
      emailEl.getAttribute("aria-label") ||
        emailEl.getAttribute("title") ||
        emailEl.getAttribute("href") ||
        emailEl.textContent ||
        ""
    );
  }
  if (!email && nameEl) {
    email = extractEmailAddress(nameEl.getAttribute("aria-label") || name);
    name = normalizeWhitespace(name.replace(/<[^>]+>/g, ""));
  }
  return { name: name || email, email };
}
