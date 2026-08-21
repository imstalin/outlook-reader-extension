export interface GitLabIssueDraft {
  title: string;
  description: string;
  acceptanceCriteria: string[];
  priority: "low" | "medium" | "high" | "critical";
  labels: string[];
  assigneeUsername?: string;
  dueDate?: string;
  emailContextMarkdown: string;
}

export interface CreateIssueBody {
  title: string;
  description: string;
  labels?: string;
  due_date?: string;
  assignee_ids?: number[];
}

export interface GitLabUpload {
  alt: string;
  url: string;
  full_path: string;
  markdown: string;
}
