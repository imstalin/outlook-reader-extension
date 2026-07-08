/**
 * Parse a GitLab issue, work-item, or merge-request URL into project/iid/kind.
 *
 * Supports nested group paths, self-hosted instances, and the new unified
 * "work items" URL that GitLab is rolling out as a replacement for `/-/issues/`:
 *   https://gitlab.com/group/sub/project/-/issues/42
 *   https://gitlab.com/group/sub/project/-/work_items/42      ← treated as issue
 *   https://gitlab.example.com/team/repo/-/merge_requests/1234
 *
 * Work items of issue type share the iid with the underlying issue, so we can
 * use the standard /projects/:id/issues/:iid REST endpoint regardless of which
 * URL flavour the user is looking at.
 */
export function parseGitLabUrl(input) {
  let url;
  try {
    url = typeof input === "string" ? new URL(input) : input;
  } catch {
    return null;
  }
  const m = url.pathname.match(
    /^\/(.+?)\/-\/(issues|work_items|merge_requests)\/(\d+)(?:[/?#].*)?$/
  );
  if (!m) return null;
  const segment = m[2];
  const kind = segment === "merge_requests" ? "mr" : "issue";
  return {
    origin: url.origin,
    projectPath: m[1],
    kind,
    iid: Number(m[3]),
    urlSegment: segment, // preserved so the UI can show "Work item" vs "Issue"
  };
}

/**
 * The GitLab REST API expects project IDs to be URL-encoded paths or numeric.
 * We always pass the encoded path so the same flow works in self-hosted setups
 * without needing to discover the numeric id first.
 */
export function projectApiId(parsed) {
  return parsed.projectPath;
}
