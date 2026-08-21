import type { CreateIssueBody, GitLabUpload } from "../types/gitlab";

export class GitLabAPI {
  private baseUrl: string;
  private _token: string;

  constructor({ baseUrl, token }: { baseUrl: string; token: string }) {
    if (!baseUrl) throw new Error("GitLab base URL is required");
    if (!token) throw new Error("GitLab personal access token is required");
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this._token = token;
  }

  get token(): string {
    return this._token;
  }

  async _request(pathOrUrl: string, opts: RequestInit = {}): Promise<unknown> {
    const url = pathOrUrl.startsWith("http")
      ? pathOrUrl
      : `${this.baseUrl}/api/v4${pathOrUrl}`;

    const headers: Record<string, string> = {
      "PRIVATE-TOKEN": this._token,
      Accept: "application/json",
      ...(opts.headers as Record<string, string>),
    };
    if (opts.body && !(opts.body instanceof FormData)) {
      headers["Content-Type"] = "application/json";
    }

    const res = await fetch(url, { ...opts, headers });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const sanitized = text.replace(this._token, "***");
      throw new Error(
        `GitLab API ${res.status} ${res.statusText}: ${sanitized.slice(0, 300)}`
      );
    }
    if (res.status === 204) return null;
    return res.json();
  }

  getCurrentUser() {
    return this._request("/user") as Promise<{ username: string; name: string }>;
  }

  createIssue(projectId: string, body: CreateIssueBody) {
    return this._request(
      `/projects/${encodeURIComponent(projectId)}/issues`,
      { method: "POST", body: JSON.stringify(body) }
    ) as Promise<{ web_url: string; iid: number }>;
  }

  uploadFile(
    projectId: string,
    file: { filename: string; content: string; mimeType: string }
  ) {
    const blob = new Blob([file.content], { type: file.mimeType });
    const form = new FormData();
    form.append("file", blob, file.filename);
    return this._request(
      `/projects/${encodeURIComponent(projectId)}/uploads`,
      { method: "POST", body: form }
    ) as Promise<GitLabUpload>;
  }

  getProjectMembers(projectId: string) {
    return this._paged(
      `/projects/${encodeURIComponent(projectId)}/members/all`
    ) as Promise<
      Array<{ id: number; username: string; name: string; state: string }>
    >;
  }

  getProjectLabels(projectId: string) {
    return this._paged(
      `/projects/${encodeURIComponent(projectId)}/labels`
    ) as Promise<Array<{ name: string }>>;
  }

  async resolveUserId(projectId: string, username: string): Promise<number | null> {
    const members = await this.getProjectMembers(projectId);
    const match = members.find(
      (m) => m.username.toLowerCase() === username.toLowerCase()
    );
    return match?.id ?? null;
  }

  private async _paged(path: string, params: Record<string, string> = {}, max = 500) {
    const url = new URL(`${this.baseUrl}/api/v4${path}`);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set("per_page", "100");
    let page = 1;
    const out: unknown[] = [];
    while (out.length < max) {
      url.searchParams.set("page", String(page));
      const batch = (await this._request(url.toString())) as unknown[];
      if (!Array.isArray(batch) || batch.length === 0) break;
      out.push(...batch);
      if (batch.length < 100) break;
      page += 1;
    }
    return out;
  }
}
