/** Request host permission for a configured API base URL (GitLab self-hosted). */
export async function ensureHostPermission(baseUrl: string): Promise<void> {
  if (!baseUrl || !chrome.permissions?.request) return;
  try {
    const origin = new URL(baseUrl).origin + "/*";
    const has = await chrome.permissions.contains({ origins: [origin] });
    if (!has) {
      const granted = await chrome.permissions.request({ origins: [origin] });
      if (!granted) {
        throw new Error(`Host permission denied for ${origin}`);
      }
    }
  } catch (e) {
    if (e instanceof Error && e.message.includes("denied")) throw e;
    // Invalid URL — ignore
  }
}
