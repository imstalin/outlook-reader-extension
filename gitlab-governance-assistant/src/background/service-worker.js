/**
 * Background service worker.
 *
 * Architecture:
 *   - The content script (running on GitLab pages) and the sidebar iframe both
 *     send requests here via chrome.runtime.sendMessage.
 *   - The PAT never leaves this worker. Pages and the sidebar only receive
 *     processed data (issue, candidates, governance, etc).
 *   - All "write" actions (assign, post comment) require an explicit confirmed
 *     flag on the message — otherwise they are rejected.
 */
import { GitLabAPI } from "../services/gitlab-api.js";
import { getSettings } from "../services/storage.js";
import { generateAIReply } from "../services/ai-backend.js";
import { parseGitLabUrl, projectApiId } from "../utils/parse-url.js";
import { registerSecret, clearSecrets, logger } from "../utils/logger.js";
import {
  bucketIssues,
  scoreCandidate,
  rankCandidates,
} from "../engine/scoring.js";
import {
  checkIssueGovernance,
  checkMergeRequestGovernance,
  buildGovernanceComment,
} from "../engine/governance.js";
import {
  draftStructuredReply,
  buildAIPayload,
} from "../engine/reply-templates.js";
import { computePlanEffortSchedule } from "../engine/sla.js";

async function getApi() {
  const settings = await getSettings();
  if (!settings.baseUrl || !settings.token) {
    throw new Error(
      "GitLab base URL and personal access token are not configured. Open the extension popup to set them."
    );
  }
  clearSecrets();
  registerSecret(settings.token);
  return { api: new GitLabAPI(settings), settings };
}

// ---------------- Message handlers ----------------

const handlers = {
  async ping() {
    return { ok: true, ts: Date.now() };
  },

  async testConnection() {
    const { api } = await getApi();
    const user = await api.getCurrentUser();
    return {
      ok: true,
      username: user.username,
      name: user.name,
    };
  },

  async analyzeTicket({ url }) {
    const parsed = parseGitLabUrl(url);
    if (!parsed) throw new Error("Not a GitLab issue or merge request URL");
    const { api, settings } = await getApi();
    const pid = projectApiId(parsed);

    if (parsed.kind === "issue") {
      const [issue, notes] = await Promise.all([
        api.getIssue(pid, parsed.iid),
        api.getIssueNotes(pid, parsed.iid),
      ]);
      // Augment with time stats if missing (some endpoints omit them).
      if (!issue.time_stats) {
        try {
          issue.time_stats = await api.getIssueTimeStats(pid, parsed.iid);
        } catch {}
      }
      const governance = checkIssueGovernance(issue, notes, {
        workingDays: settings.workingDays,
        staleThresholdDays: settings.staleThresholdDays,
      });
      return { kind: "issue", parsed, issue, notes, governance };
    } else {
      const [mr, notes] = await Promise.all([
        api.getMergeRequest(pid, parsed.iid),
        api.getMergeRequestNotes(pid, parsed.iid),
      ]);
      const governance = checkMergeRequestGovernance(mr, notes);
      return { kind: "mr", parsed, mr, notes, governance };
    }
  },

  async suggestAssignees({ url }) {
    const parsed = parseGitLabUrl(url);
    if (!parsed) throw new Error("Not a GitLab issue URL");
    if (parsed.kind !== "issue") {
      throw new Error("Assignee suggestion is only available for issues");
    }
    const { api, settings } = await getApi();
    const pid = projectApiId(parsed);
    const issue = await api.getIssue(pid, parsed.iid);

    const members = await api.getProjectMembers(pid);
    // Drop bots and access-level guests (level <= 10).
    const candidates = members.filter(
      (m) => m.state === "active" && (m.access_level ?? 30) >= 20 && !m.bot
    );

    // Fetch workload for each candidate in parallel (capped).
    const workloads = await batchMap(candidates, 5, async (m) => {
      try {
        const [issues, mrs] = await Promise.all([
          api.getUserActiveIssues(m.id),
          api.getUserOpenMergeRequests(m.id),
        ]);
        const buckets = bucketIssues(issues, {
          staleDays: settings.staleThresholdDays,
        });
        return {
          member: m,
          workload: { ...buckets, openMRs: mrs },
        };
      } catch (e) {
        logger.warn("workload fetch failed for", m.username, e.message);
        return { member: m, workload: { activeIssues: [], overdueIssues: [], blockedIssues: [], openMRs: [] } };
      }
    });

    const ctx = {
      issueLabels: issue.labels || [],
      ownerHistory: new Map(), // populated below
    };

    const scored = workloads.map(({ member, workload }) =>
      scoreCandidate(member, workload, ctx)
    );
    const top = rankCandidates(scored, 3);
    return { top, allCount: scored.length, issue };
  },

  async suggestReply({ url, useAI }) {
    const parsed = parseGitLabUrl(url);
    if (!parsed) throw new Error("Not a GitLab issue or merge request URL");
    const { api, settings } = await getApi();
    const pid = projectApiId(parsed);

    let ctx;
    if (parsed.kind === "issue") {
      const [issue, notes] = await Promise.all([
        api.getIssue(pid, parsed.iid),
        api.getIssueNotes(pid, parsed.iid),
      ]);
      let timeStats = issue.time_stats || null;
      if (!timeStats) {
        try {
          timeStats = await api.getIssueTimeStats(pid, parsed.iid);
        } catch {}
      }
      ctx = { issue, notes, timeStats };
    } else {
      const [mr, notes] = await Promise.all([
        api.getMergeRequest(pid, parsed.iid),
        api.getMergeRequestNotes(pid, parsed.iid),
      ]);
      ctx = { issue: mr, notes, timeStats: null };
    }

    if (useAI) {
      if (!settings.enableAIBackend || !settings.aiBackendUrl) {
        throw new Error("AI backend is not enabled in settings");
      }
      const payload = buildAIPayload(ctx);
      const reply = await generateAIReply({
        backendUrl: settings.aiBackendUrl,
        payload,
      });
      return { reply, source: "ai" };
    }
    const reply = draftStructuredReply(ctx);
    return { reply, source: "local" };
  },

  async assignTicket({ url, userId, username, confirmed }) {
    if (!confirmed) throw new Error("assignTicket requires confirmed:true");
    const parsed = parseGitLabUrl(url);
    if (!parsed || parsed.kind !== "issue") {
      throw new Error("Not a GitLab issue URL");
    }
    const { api } = await getApi();
    const pid = projectApiId(parsed);
    const updated = await api.updateIssue(pid, parsed.iid, {
      assignee_ids: [userId],
    });
    return { ok: true, issue: updated, username };
  },

  async postGovernanceComment({ url, body, confirmed }) {
    if (!confirmed) throw new Error("postGovernanceComment requires confirmed:true");
    if (!body || !body.trim()) throw new Error("Empty comment body");
    const parsed = parseGitLabUrl(url);
    if (!parsed) throw new Error("Not a GitLab URL");
    const { api } = await getApi();
    const pid = projectApiId(parsed);
    if (parsed.kind === "issue") {
      const note = await api.postIssueNote(pid, parsed.iid, body);
      return { ok: true, note };
    }
    const note = await api.postMergeRequestNote(pid, parsed.iid, body);
    return { ok: true, note };
  },

  async planEffortSchedule({ url }) {
    const parsed = parseGitLabUrl(url);
    if (!parsed) throw new Error("Not a GitLab URL");
    const { api } = await getApi();
    const pid = projectApiId(parsed);
    // Pull every open issue (paged, capped at 2000) and feed it through the engine.
    const issues = await api.getProjectIssues(pid, {
      state: "opened",
      scope: "all",
    });
    const report = computePlanEffortSchedule(issues);
    return report;
  },

  async findStaleTickets({
    url,
    thresholdDays = 14,
    requireAnyLabel = [],
    excludeLabels = [],
  }) {
    const parsed = parseGitLabUrl(url);
    if (!parsed) throw new Error("Not a GitLab URL");
    const { api } = await getApi();
    const pid = projectApiId(parsed);
    const issues = await api.getProjectIssues(pid, {
      state: "opened",
      scope: "all",
    });

    const cutoff = Date.now() - thresholdDays * 86400000;
    const reqSet = new Set(
      (requireAnyLabel || []).map((l) => String(l).toLowerCase()).filter(Boolean)
    );
    const excSet = new Set(
      (excludeLabels || []).map((l) => String(l).toLowerCase()).filter(Boolean)
    );

    const stale = issues
      .filter((i) => {
        const updatedMs = new Date(i.updated_at).getTime();
        if (Number.isNaN(updatedMs) || updatedMs > cutoff) return false;
        const labels = (i.labels || []).map((l) => String(l).toLowerCase());
        if (excSet.size > 0 && labels.some((l) => excSet.has(l))) return false;
        if (reqSet.size > 0 && !labels.some((l) => reqSet.has(l))) return false;
        return true;
      })
      .map((i) => ({
        iid: i.iid,
        title: i.title,
        web_url: i.web_url,
        labels: i.labels || [],
        updated_at: i.updated_at,
        due_date: i.due_date || null,
        assignees: (i.assignees || []).map((a) => ({
          name: a.name,
          username: a.username,
        })),
        daysIdle: Math.floor(
          (Date.now() - new Date(i.updated_at).getTime()) / 86400000
        ),
      }))
      .sort((a, b) => b.daysIdle - a.daysIdle);

    return {
      thresholdDays,
      requireAnyLabel: [...reqSet],
      excludeLabels: [...excSet],
      totalChecked: issues.length,
      stale,
    };
  },

  async closeStaleTickets({ url, iids, comment, confirmed }) {
    if (!confirmed) throw new Error("closeStaleTickets requires confirmed:true");
    if (!Array.isArray(iids) || iids.length === 0) {
      throw new Error("No tickets selected");
    }
    const parsed = parseGitLabUrl(url);
    if (!parsed) throw new Error("Not a GitLab URL");
    const { api } = await getApi();
    const pid = projectApiId(parsed);
    const trimmed = comment && comment.trim();

    const results = [];
    // Run sequentially to keep API load gentle and give us partial-failure clarity.
    for (const iid of iids) {
      try {
        if (trimmed) {
          await api.postIssueNote(pid, iid, trimmed);
        }
        const updated = await api.updateIssue(pid, iid, {
          state_event: "close",
        });
        results.push({ iid, ok: true, state: updated.state });
      } catch (e) {
        results.push({ iid, ok: false, error: e.message });
      }
    }
    return {
      results,
      successCount: results.filter((r) => r.ok).length,
      failureCount: results.filter((r) => !r.ok).length,
    };
  },

  async projectMembersWorkload({ url }) {
    const parsed = parseGitLabUrl(url);
    if (!parsed) throw new Error("Not a GitLab URL");
    const { api, settings } = await getApi();
    const pid = projectApiId(parsed);

    const members = await api.getProjectMembers(pid);
    const candidates = members.filter(
      (m) => m.state === "active" && (m.access_level ?? 30) >= 20 && !m.bot
    );

    const workloads = await batchMap(candidates, 5, async (m) => {
      try {
        const [issues, mrs] = await Promise.all([
          api.getUserActiveIssues(m.id),
          api.getUserOpenMergeRequests(m.id),
        ]);
        // Some of these issues may live outside the current project. Scope
        // them to *this* project so the panel matches the page context.
        const projectScopedIssues = issues.filter((i) =>
          i.web_url ? i.web_url.includes(`/${parsed.projectPath}/-/`) : true
        );
        const projectScopedMRs = mrs.filter((mr) =>
          mr.web_url ? mr.web_url.includes(`/${parsed.projectPath}/-/`) : true
        );
        const buckets = bucketIssues(projectScopedIssues, {
          staleDays: settings.staleThresholdDays,
        });
        const status = (function classifyLocal(workload) {
          const overdueCritical = (workload.overdueIssues || []).some((i) =>
            (i.labels || []).some((l) =>
              /^(?:critical|p0|priority::critical|severity::critical)$/i.test(l)
            )
          );
          const longBlocked = (workload.blockedIssues || []).filter((i) => {
            const updated = new Date(i.updated_at).getTime();
            return (Date.now() - updated) / 86400000 > 3;
          }).length;
          if (overdueCritical || longBlocked > 0) return "Not recommended";
          const n = (workload.activeIssues || []).length;
          if (n <= 3) return "Available";
          if (n <= 6) return "Busy";
          return "Overloaded";
        })({ ...buckets });
        // Slim each ticket to what the panel needs.
        const slim = (i) => ({
          iid: i.iid,
          title: i.title,
          web_url: i.web_url,
          labels: i.labels || [],
          due_date: i.due_date || null,
          updated_at: i.updated_at,
          state: i.state,
        });
        return {
          member: {
            id: m.id,
            username: m.username,
            name: m.name,
            avatar_url: m.avatar_url || null,
            web_url: m.web_url || null,
            access_level: m.access_level,
          },
          status,
          counts: {
            active: buckets.activeIssues.length,
            overdue: buckets.overdueIssues.length,
            blocked: buckets.blockedIssues.length,
            mrs: projectScopedMRs.length,
          },
          activeIssues: buckets.activeIssues.map(slim),
          overdueIssues: buckets.overdueIssues.map(slim),
          blockedIssues: buckets.blockedIssues.map(slim),
          openMRs: projectScopedMRs.map((mr) => ({
            iid: mr.iid,
            title: mr.title,
            web_url: mr.web_url,
            labels: mr.labels || [],
            updated_at: mr.updated_at,
          })),
        };
      } catch (e) {
        logger.warn("workload fetch failed for", m.username, e.message);
        return {
          member: { id: m.id, username: m.username, name: m.name },
          status: "Unknown",
          counts: { active: 0, overdue: 0, blocked: 0, mrs: 0 },
          activeIssues: [],
          overdueIssues: [],
          blockedIssues: [],
          openMRs: [],
          error: e.message,
        };
      }
    });

    // Stable sort: Overloaded → Busy → Not recommended → Available, then by active count desc.
    const order = { Overloaded: 0, Busy: 1, "Not recommended": 2, Available: 3, Unknown: 4 };
    workloads.sort((a, b) => {
      const ord = (order[a.status] ?? 9) - (order[b.status] ?? 9);
      if (ord !== 0) return ord;
      return b.counts.active - a.counts.active;
    });

    return {
      members: workloads,
      totals: {
        memberCount: workloads.length,
        totalActive: workloads.reduce((s, w) => s + w.counts.active, 0),
        totalOverdue: workloads.reduce((s, w) => s + w.counts.overdue, 0),
        totalBlocked: workloads.reduce((s, w) => s + w.counts.blocked, 0),
        totalMRs: workloads.reduce((s, w) => s + w.counts.mrs, 0),
      },
    };
  },

  async labelOverview({ url }) {
    const parsed = parseGitLabUrl(url);
    if (!parsed) throw new Error("Not a GitLab URL");
    const { api } = await getApi();
    const pid = projectApiId(parsed);

    // Pull project labels (for colour + ordering) and every open issue.
    const [labels, openIssues] = await Promise.all([
      api.getProjectLabels(pid).catch(() => []),
      api.getProjectIssues(pid, { state: "opened", scope: "all" }),
    ]);

    const labelMeta = new Map(
      (labels || []).map((l) => [
        l.name.toLowerCase(),
        { name: l.name, color: l.color || null, description: l.description || null },
      ])
    );

    // Tally per label.
    const now = Date.now();
    const tally = new Map(); // lc-name -> stats
    let unlabeledTotal = 0;
    let unlabeledUnassigned = 0;

    for (const issue of openIssues) {
      const assignees = issue.assignees || (issue.assignee ? [issue.assignee] : []);
      const assigned = assignees.length > 0;
      const overdue =
        issue.due_date && new Date(issue.due_date).getTime() < now;
      const blockedLabel = (issue.labels || []).some((l) =>
        /^(?:blocked|status::blocked|needs-info)$/i.test(l)
      );

      if (!issue.labels || issue.labels.length === 0) {
        unlabeledTotal += 1;
        if (!assigned) unlabeledUnassigned += 1;
        continue;
      }

      for (const lbl of issue.labels) {
        const key = String(lbl).toLowerCase();
        if (!tally.has(key)) {
          tally.set(key, {
            name: labelMeta.get(key)?.name || lbl,
            color: labelMeta.get(key)?.color || null,
            description: labelMeta.get(key)?.description || null,
            total: 0,
            assigned: 0,
            unassigned: 0,
            overdue: 0,
            blocked: 0,
            byUser: new Map(),
          });
        }
        const t = tally.get(key);
        t.total += 1;
        if (assigned) t.assigned += 1;
        else t.unassigned += 1;
        if (overdue) t.overdue += 1;
        if (blockedLabel) t.blocked += 1;
        for (const a of assignees) {
          const name = a.name || a.username || "unknown";
          t.byUser.set(name, (t.byUser.get(name) || 0) + 1);
        }
      }
    }

    // Serialise + sort.
    const out = [...tally.values()]
      .map((t) => ({
        ...t,
        byUser: [...t.byUser.entries()]
          .map(([name, count]) => ({ name, count }))
          .sort((a, b) => b.count - a.count)
          .slice(0, 5),
      }))
      .sort((a, b) => b.total - a.total);

    return {
      labels: out,
      totals: {
        openIssues: openIssues.length,
        uniqueLabels: out.length,
        unlabeled: { total: unlabeledTotal, unassigned: unlabeledUnassigned },
      },
    };
  },

  async buildGovernanceComment({ url, assigneeUsername, reason }) {
    const parsed = parseGitLabUrl(url);
    if (!parsed) throw new Error("Not a GitLab URL");
    const { api, settings } = await getApi();
    const pid = projectApiId(parsed);
    if (parsed.kind === "issue") {
      const [issue, notes] = await Promise.all([
        api.getIssue(pid, parsed.iid),
        api.getIssueNotes(pid, parsed.iid),
      ]);
      const governance = checkIssueGovernance(issue, notes, {
        workingDays: settings.workingDays,
        staleThresholdDays: settings.staleThresholdDays,
      });
      return {
        body: buildGovernanceComment({
          type: "issue",
          governance,
          assigneeUsername,
          reason,
        }),
        governance,
      };
    }
    const [mr, notes] = await Promise.all([
      api.getMergeRequest(pid, parsed.iid),
      api.getMergeRequestNotes(pid, parsed.iid),
    ]);
    const governance = checkMergeRequestGovernance(mr, notes);
    return {
      body: buildGovernanceComment({ type: "mr", governance }),
      governance,
    };
  },
};

// ---------------- Wire up runtime listener ----------------

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const handler = handlers[msg?.type];
  if (!handler) {
    sendResponse({ ok: false, error: `Unknown message type: ${msg?.type}` });
    return false;
  }
  (async () => {
    try {
      const data = await handler(msg.payload || {});
      sendResponse({ ok: true, data });
    } catch (e) {
      logger.error(`handler "${msg.type}" failed:`, e.message);
      sendResponse({ ok: false, error: e.message || String(e) });
    }
  })();
  return true; // keep the message channel open for async sendResponse
});

// Helper: bounded-concurrency map.
async function batchMap(items, limit, fn) {
  const out = [];
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return out;
}
