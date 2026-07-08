import type { EmailThread } from "../types/thread";

export function buildAnalyzePrompt(thread: EmailThread): string {
  const compact = thread.messages
    .map((m, i) => {
      const body = m.bodyText.slice(0, 2000);
      return `[${i + 1}] ${m.sentAt ?? "?"} | ${m.sender.name} <${m.sender.email}>\n${body}`;
    })
    .join("\n---\n");

  return [
    "Analyze this email thread. Return JSON matching this schema:",
    "{",
    '  "summary": "string (2-4 sentences, plain business language)",',
    '  "actionItems": [{ "text": "", "owner": "", "dueDate": "", "status": "open|done|unclear" }],',
    '  "pendingQuestions": ["string"],',
    '  "blockers": ["string"],',
    '  "decisions": ["string"],',
    '  "followUps": ["string"],',
    '  "managerBrief": {',
    '    "whatHappened": "",',
    '    "whoOwnsIt": ["name or role"],',
    '    "whatIsPending": ["string"],',
    '    "decisionNeeded": "string or null",',
    '    "suggestedNextReply": "short outline",',
    '    "suggestedGitLabTask": "one-line task title"',
    "  },",
    '  "risks": [{ "type": "delay|ownership|missing_eta|blocker|escalation|other", "message": "", "severity": "low|medium|high" }],',
    '  "suggestedGitLabIssue": {',
    '    "title": "",',
    '    "description": "markdown",',
    '    "acceptanceCriteria": ["string"],',
    '    "priority": "low|medium|high|critical",',
    '    "labels": ["string"],',
    '    "assigneeUsername": "gitlab username or empty",',
    '    "dueDate": "YYYY-MM-DD or empty",',
    '    "emailContextMarkdown": "brief thread summary with outlook link"',
    "  },",
    '  "suggestedReplyTone": "concise|polite|assertive|technical|management_update|follow_up_reminder"',
    "}",
    "",
    `Subject: ${thread.subject}`,
    `Outlook URL: ${thread.outlookUrl}`,
    "",
    "Thread:",
    compact,
  ].join("\n");
}

export const ANALYZE_SYSTEM =
  "You are an Engineering Manager assistant. Extract actionable intelligence from email threads. Reply with strict JSON only. Be concise and practical.";
