import type { ReplyTone, ThreadAnalysis } from "../types/analysis";
import type { EmailThread } from "../types/thread";
import type { GitLabIssueDraft } from "../types/gitlab";
import {
  chatCompletion,
  safeParseJson,
  testAIConnection,
} from "../../services/ai-provider";
import { getSettings, getCachedAnalysis, setCachedAnalysis } from "../../services/storage";
import { ANALYZE_SYSTEM, buildAnalyzePrompt } from "../../prompts/analyze-thread";
import { buildReplyPrompt } from "../../prompts/suggest-reply";
import {
  emptyAnalysis,
  enrichRisks,
  normalizeAnalysis,
} from "../../engine/risk-rules";

export async function analyzeThread(thread: EmailThread): Promise<ThreadAnalysis> {
  const cached = await getCachedAnalysis(thread.threadId);
  if (cached) return cached;

  const settings = await getSettings();
  if (!settings.openai.apiKey) {
    throw new Error("OpenAI API key not configured. Open extension settings.");
  }

  const raw = await chatCompletion({
    apiKey: settings.openai.apiKey,
    baseUrl: settings.openai.baseUrl,
    model: settings.openai.model,
    jsonMode: true,
    temperature: 0.2,
    messages: [
      { role: "system", content: ANALYZE_SYSTEM },
      { role: "user", content: buildAnalyzePrompt(thread) },
    ],
  });

  const parsed = normalizeAnalysis(safeParseJson(raw, emptyAnalysis()));
  parsed.risks = enrichRisks(thread, parsed);

  if (!parsed.suggestedGitLabIssue.emailContextMarkdown) {
    parsed.suggestedGitLabIssue.emailContextMarkdown = [
      `**Subject:** ${thread.subject}`,
      `**Outlook:** ${thread.outlookUrl}`,
      "",
      parsed.summary,
    ].join("\n");
  }

  await setCachedAnalysis(thread.threadId, parsed);
  return parsed;
}

export async function suggestReply(
  thread: EmailThread,
  tone: ReplyTone
): Promise<{ text: string; tone: ReplyTone }> {
  const settings = await getSettings();
  if (!settings.openai.apiKey) {
    throw new Error("OpenAI API key not configured.");
  }

  const { system, user } = buildReplyPrompt(thread, tone);
  const text = await chatCompletion({
    apiKey: settings.openai.apiKey,
    baseUrl: settings.openai.baseUrl,
    model: settings.openai.model,
    jsonMode: false,
    temperature: 0.6,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
  });

  return { text: text.trim(), tone };
}

export async function suggestGitLabIssue(
  thread: EmailThread,
  analysis?: ThreadAnalysis
): Promise<GitLabIssueDraft> {
  const a = analysis ?? (await analyzeThread(thread));
  return a.suggestedGitLabIssue;
}

export async function testAI() {
  const settings = await getSettings();
  return testAIConnection({
    apiKey: settings.openai.apiKey,
    baseUrl: settings.openai.baseUrl,
  });
}
