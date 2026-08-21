import type { EmailMessage, EmailThread, Person } from "../types/thread";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatPeople(people: Person[]): string {
  if (!people.length) return "";
  return people
    .map((p) => {
      if (p.name && p.email && p.name !== p.email) {
        return `${escapeHtml(p.name)} &lt;${escapeHtml(p.email)}&gt;`;
      }
      return escapeHtml(p.name || p.email);
    })
    .join(", ");
}

function formatMessageBody(msg: EmailMessage): string {
  if (msg.bodyHtml?.trim()) return msg.bodyHtml;
  return `<pre class="plain">${escapeHtml(msg.bodyText || "")}</pre>`;
}

function formatAttachments(msg: EmailMessage): string {
  if (!msg.attachments?.length) return "";
  const items = msg.attachments
    .map((a) => {
      const size = a.size ? ` (${escapeHtml(a.size)})` : "";
      return `<li>${escapeHtml(a.name)}${size}</li>`;
    })
    .join("");
  return `<p class="meta"><strong>Attachments</strong></p><ul>${items}</ul>`;
}

export function sanitizeEmailFilename(subject: string, ext: "html" | "md"): string {
  const cleaned = subject
    .replace(/[^\w\s.-]+/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 80)
    .replace(/^[-.]+|[-.]+$/g, "");
  return `${cleaned || "email-thread"}.${ext}`;
}

export function buildEmailHtml(thread: EmailThread): string {
  const messages = thread.messages
    .map((msg, i) => {
      const from = formatPeople([msg.sender]);
      const to = formatPeople(msg.to);
      const cc = formatPeople(msg.cc);
      return `
<article class="message${msg.isLatest ? " latest" : ""}">
  <header>
    <p class="msg-index">Message ${i + 1}${msg.isLatest ? " (latest)" : ""}</p>
    <p><strong>From:</strong> ${from || "(unknown)"}</p>
    ${to ? `<p><strong>To:</strong> ${to}</p>` : ""}
    ${cc ? `<p><strong>Cc:</strong> ${cc}</p>` : ""}
    ${msg.sentAt ? `<p><strong>Sent:</strong> ${escapeHtml(msg.sentAt)}</p>` : ""}
  </header>
  <div class="body">${formatMessageBody(msg)}</div>
  ${formatAttachments(msg)}
</article>`;
    })
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(thread.subject)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #0f172a; max-width: 800px; margin: 24px auto; padding: 0 16px; }
    h1 { font-size: 20px; }
    .thread-meta { color: #64748b; font-size: 13px; margin-bottom: 24px; }
    .message { border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px; margin-bottom: 16px; }
    .message.latest { border-color: #93c5fd; }
    .msg-index { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: #64748b; }
    header p { margin: 4px 0; font-size: 13px; }
    .body { margin-top: 12px; font-size: 14px; line-height: 1.5; }
    .plain { white-space: pre-wrap; font-family: inherit; }
    .meta { font-size: 12px; color: #64748b; }
  </style>
</head>
<body>
  <h1>${escapeHtml(thread.subject)}</h1>
  <p class="thread-meta">
    Captured ${escapeHtml(thread.capturedAt)}
    ${thread.outlookUrl ? ` · <a href="${escapeHtml(thread.outlookUrl)}">Open in Outlook</a>` : ""}
  </p>
  ${messages}
</body>
</html>`;
}

export function buildEmailMarkdown(thread: EmailThread): string {
  const messages = thread.messages
    .map((msg, i) => {
      const from = msg.sender.name
        ? `${msg.sender.name} <${msg.sender.email}>`
        : msg.sender.email;
      const to = msg.to.map((p) => p.name || p.email).join(", ");
      const cc = msg.cc.map((p) => p.name || p.email).join(", ");
      const atts = msg.attachments.map((a) => a.name).join(", ");
      return [
        `### Message ${i + 1}${msg.isLatest ? " (latest)" : ""}`,
        `**From:** ${from || "(unknown)"}`,
        to ? `**To:** ${to}` : "",
        cc ? `**Cc:** ${cc}` : "",
        msg.sentAt ? `**Sent:** ${msg.sentAt}` : "",
        atts ? `**Attachments:** ${atts}` : "",
        "",
        msg.bodyText || "",
      ]
        .filter((line) => line !== "")
        .join("\n");
    })
    .join("\n\n---\n\n");

  return [
    `# ${thread.subject}`,
    "",
    `Captured ${thread.capturedAt}${thread.outlookUrl ? ` · [Open in Outlook](${thread.outlookUrl})` : ""}`,
    "",
    messages,
  ].join("\n");
}

export function buildEmailAttachment(
  thread: EmailThread,
  format: "html" | "md" = "html"
): {
  filename: string;
  content: string;
  mimeType: string;
} {
  if (format === "md") {
    return {
      filename: sanitizeEmailFilename(thread.subject, "md"),
      content: buildEmailMarkdown(thread),
      mimeType: "text/markdown",
    };
  }
  return {
    filename: sanitizeEmailFilename(thread.subject, "html"),
    content: buildEmailHtml(thread),
    mimeType: "text/html",
  };
}
