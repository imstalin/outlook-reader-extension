/**
 * Thin wrapper around the GitLab v4 REST API.
 *
 * The instance never logs the personal access token. All requests go directly
 * from the extension to the configured GitLab base URL — no third-party hop.
 */
export class GitLabAPI {
  constructor({ baseUrl, token }) {
    if (!baseUrl) throw new Error("GitLab base URL is required");
    if (!token) throw new Error("GitLab personal access token is required");
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this._token = token;
  }

  async _request(pathOrUrl, opts = {}) {
    const url = pathOrUrl.startsWith("http")
      ? pathOrUrl
      : `${this.baseUrl}/api/v4${pathOrUrl}`;

    const headers = {
      "PRIVATE-TOKEN": this._token,
      Accept: "application/json",
      ...(opts.headers || {}),
    };
    if (opts.body && !(opts.body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
    }

    const res = await fetch(url, { ...opts, headers });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      // Strip the token if it accidentally leaked into the URL of an error.
      const sanitized = text.replace(this._token, "***");
      throw new Error(
        `GitLab API ${res.method || opts.method || "GET"} ${url.replace(
          this._token,
          "***"
        )} → ${res.status} ${res.statusText} :: ${sanitized.slice(0, 300)}`
      );
    }
    if (res.status === 204) return null;
    return res.json();
  }

  async _paged(path, params = {}, max = 500) {
    const url = new URL(`${this.baseUrl}/api/v4${path}`);
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
    url.searchParams.set("per_page", "100");
    let page = 1;
    const out = [];
    while (out.length < max) {
      url.searchParams.set("page", String(page));
      const batch = await this._request(url.toString());
      if (!Array.isArray(batch) || batch.length === 0) break;
      out.push(...batch);
      if (batch.length < 100) break;
      page += 1;
    }
    return out;
  }

  // ---------- Projects ----------
  getProject(projectId) {
    return this._request(`/projects/${encodeURIComponent(projectId)}`);
  }

  // ---------- Issues ----------
  getIssue(projectId, iid) {
    return this._request(
      `/projects/${encodeURIComponent(projectId)}/issues/${iid}`
    );
  }

  updateIssue(projectId, iid, body) {
    return this._request(
      `/projects/${encodeURIComponent(projectId)}/issues/${iid}`,
      { method: "PUT", body: JSON.stringify(body) }
    );
  }

  // ---------- Notes (comments) ----------
  getIssueNotes(projectId, iid) {
    return this._paged(
      `/projects/${encodeURIComponent(projectId)}/issues/${iid}/notes`,
      { sort: "asc", order_by: "created_at" }
    );
  }

  postIssueNote(projectId, iid, body) {
    return this._request(
      `/projects/${encodeURIComponent(projectId)}/issues/${iid}/notes`,
      { method: "POST", body: JSON.stringify({ body }) }
    );
  }

  // ---------- Discussions ----------
  getIssueDiscussions(projectId, iid) {
    return this._paged(
      `/projects/${encodeURIComponent(projectId)}/issues/${iid}/discussions`
    );
  }

  // ---------- Merge Requests ----------
  getMergeRequest(projectId, iid) {
    return this._request(
      `/projects/${encodeURIComponent(projectId)}/merge_requests/${iid}`
    );
  }

  getMergeRequestNotes(projectId, iid) {
    return this._paged(
      `/projects/${encodeURIComponent(
        projectId
      )}/merge_requests/${iid}/notes`,
      { sort: "asc", order_by: "created_at" }
    );
  }

  postMergeRequestNote(projectId, iid, body) {
    return this._request(
      `/projects/${encodeURIComponent(projectId)}/merge_requests/${iid}/notes`,
      { method: "POST", body: JSON.stringify({ body }) }
    );
  }

  // ---------- Members ----------
  getProjectMembers(projectId) {
    return this._paged(
      `/projects/${encodeURIComponent(projectId)}/members/all`
    );
  }

  // ---------- Labels ----------
  getProjectLabels(projectId) {
    return this._paged(
      `/projects/${encodeURIComponent(projectId)}/labels`,
      { with_counts: false }
    );
  }

  // ---------- Project-wide issue query ----------
  getProjectIssues(projectId, params = {}) {
    return this._paged(
      `/projects/${encodeURIComponent(projectId)}/issues`,
      params,
      2000 // cap so a runaway project doesn't hang the worker
    );
  }

  // ---------- Workload per user ----------
  getUserActiveIssues(userId) {
    return this._paged(`/issues`, {
      assignee_id: userId,
      state: "opened",
      scope: "all",
    });
  }

  getUserOpenMergeRequests(userId) {
    return this._paged(`/merge_requests`, {
      assignee_id: userId,
      state: "opened",
      scope: "all",
    });
  }

  // ---------- Time tracking ----------
  getIssueTimeStats(projectId, iid) {
    return this._request(
      `/projects/${encodeURIComponent(
        projectId
      )}/issues/${iid}/time_stats`
    );
  }

  // ---------- Current user (smoke test) ----------
  getCurrentUser() {
    return this._request(`/user`);
  }
}
