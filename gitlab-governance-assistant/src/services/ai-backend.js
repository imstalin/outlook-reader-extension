/**
 * Optional AI backend client.
 *
 * Disabled by default. When the user opts in, the extension sends *only* the
 * minimum context needed to draft a reply (issue title, last few comments) to
 * the configured backend URL. No PAT, no member directory, no full history.
 */
export async function generateAIReply({ backendUrl, payload }) {
  if (!backendUrl) throw new Error("AI backend URL is not configured");
  const res = await fetch(backendUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`AI backend ${res.status} ${res.statusText}`);
  }
  const data = await res.json();
  if (typeof data?.reply !== "string") {
    throw new Error("AI backend response missing 'reply' field");
  }
  return data.reply;
}
