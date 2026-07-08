import type { ReplyTone } from "../types/analysis";
import type { EmailThread } from "../types/thread";
import { compactThread } from "../services/ai-provider";

const STYLE_GUIDES: Record<ReplyTone, string> = {
  concise: "Short, direct, minimal fluff. 2-4 sentences unless bullets are needed.",
  polite: "Warm and courteous. Professional greetings and thank-yous.",
  assertive: "Clear expectations and deadlines. Firm but respectful.",
  technical: "Precise, structured, fact-driven. Numbered steps when useful.",
  management_update: "Executive summary style: status, owner, ETA, blockers, next step.",
  follow_up_reminder: "Gentle nudge referencing prior ask. Include specific pending item and suggested date.",
};

export function buildReplyPrompt(thread: EmailThread, tone: ReplyTone): {
  system: string;
  user: string;
} {
  return {
    system:
      "You draft email replies. Return ONLY the reply body text — no subject, no JSON, no quoted history.",
    user: [
      `Tone: ${tone}`,
      `Guidance: ${STYLE_GUIDES[tone]}`,
      "",
      "Write a complete reply to the latest message in this thread.",
      "Address the sender directly. Acknowledge key points, answer questions when possible,",
      "propose clear next steps, and end with an appropriate signoff.",
      "",
      compactThread(thread),
    ].join("\n"),
  };
}
