import type { Risk, ThreadAnalysis } from "../types/analysis";
import type { EmailThread } from "../types/thread";

const MISSING_ETA = /\b(tbd|t\.b\.d|no eta|unknown timeline|asap only|soon™)\b/i;
const UNCLEAR_OWNER = /\b(someone|team|we need to|can you|who owns|unclear owner)\b/i;

export function enrichRisks(
  thread: EmailThread,
  analysis: ThreadAnalysis
): Risk[] {
  const risks = [...(analysis.risks || [])];
  const seen = new Set(risks.map((r) => r.message.toLowerCase()));

  const latest = thread.latestMessage?.bodyText || "";
  const allText = thread.messages.map((m) => m.bodyText).join("\n");

  if (MISSING_ETA.test(allText) && !seen.has("missing eta")) {
    risks.push({
      type: "missing_eta",
      message: "Thread mentions work without a clear ETA or deadline.",
      severity: "medium",
    });
  }

  if (UNCLEAR_OWNER.test(latest) && analysis.managerBrief.whoOwnsIt.length === 0) {
    risks.push({
      type: "ownership",
      message: "Latest message has unclear ownership — no assignee identified.",
      severity: "high",
    });
  }

  for (const item of analysis.actionItems) {
    if (!item.owner && !seen.has(`no owner: ${item.text}`)) {
      risks.push({
        type: "ownership",
        message: `Action item has no owner: "${item.text.slice(0, 80)}"`,
        severity: "medium",
      });
    }
  }

  return risks;
}

export function emptyAnalysis(): ThreadAnalysis {
  return {
    summary: "",
    actionItems: [],
    pendingQuestions: [],
    blockers: [],
    decisions: [],
    followUps: [],
    managerBrief: {
      whatHappened: "",
      whoOwnsIt: [],
      whatIsPending: [],
      decisionNeeded: null,
      suggestedNextReply: "",
      suggestedGitLabTask: "",
    },
    risks: [],
    suggestedGitLabIssue: {
      title: "",
      description: "",
      acceptanceCriteria: [],
      priority: "medium",
      labels: [],
      emailContextMarkdown: "",
    },
    suggestedReplyTone: "concise",
  };
}

export function normalizeAnalysis(raw: Partial<ThreadAnalysis>): ThreadAnalysis {
  const base = emptyAnalysis();
  return {
    summary: typeof raw.summary === "string" ? raw.summary : base.summary,
    actionItems: Array.isArray(raw.actionItems)
      ? raw.actionItems.map((a) => ({
          text: String(a?.text ?? ""),
          owner: a?.owner ? String(a.owner) : undefined,
          dueDate: a?.dueDate ? String(a.dueDate) : undefined,
          status: (["open", "done", "unclear"] as const).includes(a?.status as "open")
            ? (a!.status as "open" | "done" | "unclear")
            : "open",
        }))
      : [],
    pendingQuestions: Array.isArray(raw.pendingQuestions)
      ? raw.pendingQuestions.map(String)
      : [],
    blockers: Array.isArray(raw.blockers) ? raw.blockers.map(String) : [],
    decisions: Array.isArray(raw.decisions) ? raw.decisions.map(String) : [],
    followUps: Array.isArray(raw.followUps) ? raw.followUps.map(String) : [],
    managerBrief: {
      whatHappened: raw.managerBrief?.whatHappened ?? "",
      whoOwnsIt: Array.isArray(raw.managerBrief?.whoOwnsIt)
        ? raw.managerBrief!.whoOwnsIt.map(String)
        : [],
      whatIsPending: Array.isArray(raw.managerBrief?.whatIsPending)
        ? raw.managerBrief!.whatIsPending.map(String)
        : [],
      decisionNeeded:
        typeof raw.managerBrief?.decisionNeeded === "string"
          ? raw.managerBrief.decisionNeeded
          : null,
      suggestedNextReply: raw.managerBrief?.suggestedNextReply ?? "",
      suggestedGitLabTask: raw.managerBrief?.suggestedGitLabTask ?? "",
    },
    risks: Array.isArray(raw.risks)
      ? raw.risks.map((r) => ({
          type: (["delay", "ownership", "missing_eta", "blocker", "escalation", "other"] as const).includes(
            r?.type as "delay"
          )
            ? (r!.type as Risk["type"])
            : "other",
          message: String(r?.message ?? ""),
          severity: (["low", "medium", "high"] as const).includes(r?.severity as "low")
            ? (r!.severity as Risk["severity"])
            : "medium",
        }))
      : [],
    suggestedGitLabIssue: {
      title: raw.suggestedGitLabIssue?.title ?? "",
      description: raw.suggestedGitLabIssue?.description ?? "",
      acceptanceCriteria: Array.isArray(raw.suggestedGitLabIssue?.acceptanceCriteria)
        ? raw.suggestedGitLabIssue!.acceptanceCriteria.map(String)
        : [],
      priority: (["low", "medium", "high", "critical"] as const).includes(
        raw.suggestedGitLabIssue?.priority as "low"
      )
        ? (raw.suggestedGitLabIssue!.priority as "low" | "medium" | "high" | "critical")
        : "medium",
      labels: Array.isArray(raw.suggestedGitLabIssue?.labels)
        ? raw.suggestedGitLabIssue!.labels.map(String)
        : [],
      assigneeUsername: raw.suggestedGitLabIssue?.assigneeUsername || undefined,
      dueDate: raw.suggestedGitLabIssue?.dueDate || undefined,
      emailContextMarkdown: raw.suggestedGitLabIssue?.emailContextMarkdown ?? "",
    },
    suggestedReplyTone: (REPLY_TONES as readonly string[]).includes(raw.suggestedReplyTone ?? "")
      ? (raw.suggestedReplyTone as ThreadAnalysis["suggestedReplyTone"])
      : "concise",
  };
}

const REPLY_TONES = [
  "concise",
  "polite",
  "assertive",
  "technical",
  "management_update",
  "follow_up_reminder",
] as const;
