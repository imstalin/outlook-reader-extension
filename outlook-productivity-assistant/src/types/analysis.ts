import type { GitLabIssueDraft } from "./gitlab";

export type ReplyTone =
  | "concise"
  | "polite"
  | "assertive"
  | "technical"
  | "management_update"
  | "follow_up_reminder";

export interface ActionItem {
  text: string;
  owner?: string;
  dueDate?: string;
  status: "open" | "done" | "unclear";
}

export interface ManagerBrief {
  whatHappened: string;
  whoOwnsIt: string[];
  whatIsPending: string[];
  decisionNeeded: string | null;
  suggestedNextReply: string;
  suggestedGitLabTask: string;
}

export interface Risk {
  type: "delay" | "ownership" | "missing_eta" | "blocker" | "escalation" | "other";
  message: string;
  severity: "low" | "medium" | "high";
}

export interface ThreadAnalysis {
  summary: string;
  actionItems: ActionItem[];
  pendingQuestions: string[];
  blockers: string[];
  decisions: string[];
  followUps: string[];
  managerBrief: ManagerBrief;
  risks: Risk[];
  suggestedGitLabIssue: GitLabIssueDraft;
  suggestedReplyTone: ReplyTone;
}

export interface FollowUpDraft {
  recipient: string;
  body: string;
}
