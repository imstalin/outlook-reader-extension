import { GitLabAPI } from "../../services/gitlab-api";
import { getLastThread, getSettings } from "../../services/storage";
import type { GitLabIssueDraft } from "../../types/gitlab";
import { buildEmailAttachment } from "../../utils/email-attachment";
import { clearSecrets, registerSecret, logger } from "../../utils/logger";
import { ensureHostPermission } from "../../utils/permissions";

async function getApi() {
  const settings = await getSettings();
  if (!settings.gitlab.baseUrl || !settings.gitlab.token) {
    throw new Error(
      "GitLab base URL and personal access token are not configured."
    );
  }
  await ensureHostPermission(settings.gitlab.baseUrl);
  clearSecrets();
  registerSecret(settings.gitlab.token);
  return { api: new GitLabAPI(settings.gitlab), settings };
}

export async function testGitLabConnection() {
  const { api } = await getApi();
  const user = await api.getCurrentUser();
  return { username: user.username, name: user.name };
}

export async function createGitLabIssue(payload: {
  projectId: string;
  draft: GitLabIssueDraft;
  confirmed: boolean;
  attachEmail?: boolean;
}) {
  if (!payload.confirmed) {
    throw new Error("createGitLabIssue requires confirmed:true");
  }
  if (!payload.projectId?.trim()) {
    throw new Error("GitLab project ID is required.");
  }

  const { api } = await getApi();
  const draft = payload.draft;
  const attachEmail = Boolean(payload.attachEmail);

  let attachedEmail: string | undefined;
  let attachmentMarkdown = "";

  if (attachEmail) {
    const thread = await getLastThread();
    if (!thread) {
      throw new Error(
        "No email thread available to attach. Open an email in Outlook and refresh."
      );
    }
    let file = buildEmailAttachment(thread, "html");
    let uploaded;
    try {
      uploaded = await api.uploadFile(payload.projectId, file);
    } catch (err) {
      logger.warn("HTML email upload failed, retrying as markdown:", err);
      file = buildEmailAttachment(thread, "md");
      uploaded = await api.uploadFile(payload.projectId, file);
    }
    attachedEmail = file.filename;
    attachmentMarkdown = [
      "",
      "## Email attachment",
      uploaded.markdown,
      `_Snapshot of Outlook thread “${thread.subject}”._`,
    ].join("\n");
  }

  const description = [
    draft.description,
    "",
    "## Acceptance criteria",
    ...(draft.acceptanceCriteria.length
      ? draft.acceptanceCriteria.map((ac) => `- [ ] ${ac}`)
      : ["- [ ] TBD"]),
    "",
    "## Email context",
    draft.emailContextMarkdown,
    attachmentMarkdown,
  ].join("\n");

  const body: Record<string, unknown> = {
    title: draft.title || "Untitled task from email",
    description,
    labels: draft.labels?.length ? draft.labels.join(",") : undefined,
    due_date: draft.dueDate || undefined,
  };

  if (draft.assigneeUsername) {
    const userId = await api.resolveUserId(
      payload.projectId,
      draft.assigneeUsername
    );
    if (userId) body.assignee_ids = [userId];
    else logger.warn("assignee not found:", draft.assigneeUsername);
  }

  const issue = await api.createIssue(payload.projectId, body as never);
  return { webUrl: issue.web_url, iid: issue.iid, attachedEmail };
}

export async function listProjectLabels(projectId: string) {
  const { api } = await getApi();
  const labels = await api.getProjectLabels(projectId);
  return labels.map((l) => l.name);
}
