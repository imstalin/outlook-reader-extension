import type { GitLabIssueDraft } from "./gitlab";
import type { ReplyTone, ThreadAnalysis } from "./analysis";
import type { EmailThread } from "./thread";

export interface AppSettings {
  openai: {
    apiKey: string;
    model: string;
    baseUrl: string;
    enabled: boolean;
  };
  gitlab: {
    baseUrl: string;
    token: string;
    defaultProjectId: string;
  };
  preferences: {
    defaultReplyTone: ReplyTone;
    defaultTab: string;
  };
}

export type BgRequest =
  | { type: "ping" }
  | { type: "getSettings" }
  | { type: "setSettings"; payload: Partial<AppSettings> }
  | { type: "captureThread" }
  | { type: "getLastThread" }
  | { type: "analyzeThread"; payload: { threadId?: string } }
  | { type: "suggestReply"; payload: { threadId?: string; tone: ReplyTone } }
  | { type: "insertReply"; payload: { text: string } }
  | { type: "suggestGitLabIssue"; payload: { threadId?: string; analysis?: ThreadAnalysis } }
  | {
      type: "createGitLabIssue";
      payload: {
        projectId: string;
        draft: GitLabIssueDraft;
        confirmed: boolean;
        attachEmail?: boolean;
      };
    }
  | { type: "testGitLabConnection" }
  | { type: "testAIConnection" };

export interface BgResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export interface CreateIssueResult {
  webUrl: string;
  iid: number;
  attachedEmail?: string;
}

export type ThreadEvent =
  | { type: "THREAD_CAPTURED"; payload: EmailThread }
  | { type: "THREAD_CLEARED" };
