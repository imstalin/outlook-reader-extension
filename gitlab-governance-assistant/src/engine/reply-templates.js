/**
 * Local (no-AI) reply drafter.
 *
 * Produces a structured update following the required template:
 *
 *   Progress:
 *   Completed:
 *   In Progress:
 *   Blockers:
 *   Effort Spent:
 *   Remaining Effort:
 *   ETA:
 *   Next Action:
 *
 * Heuristics:
 *   - Pull "Completed" / "In Progress" / "Blockers" hints from the latest 5
 *     user comments using simple keyword matching.
 *   - Pull effort numbers from time_stats.
 *   - Suggest ETA = due_date if present, else "TBD".
 *
 * The result is intentionally a *draft* — the EM is expected to edit before
 * inserting. We never auto-post.
 */

function takeRecent(notes, n = 5) {
  return (notes || []).filter((x) => !x.system).slice(-n);
}

function extractHints(text = "") {
  const lower = text.toLowerCase();
  const hints = { completed: [], inProgress: [], blocked: [] };
  const sentences = text
    .split(/[\.\n!\?]/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const s of sentences) {
    const sl = s.toLowerCase();
    if (/(done|completed|finished|merged|deployed|shipped|fixed)/.test(sl)) {
      hints.completed.push(truncate(s, 120));
    } else if (/(working on|in progress|implementing|reviewing|wip)/.test(sl)) {
      hints.inProgress.push(truncate(s, 120));
    } else if (/(blocked|waiting|stuck|need|awaiting|depends on)/.test(sl)) {
      hints.blocked.push(truncate(s, 120));
    }
  }
  return hints;
}

function truncate(s, n) {
  return s.length <= n ? s : s.slice(0, n - 1) + "…";
}

function secondsToHours(s) {
  if (!s || s <= 0) return 0;
  return Math.round((s / 3600) * 10) / 10;
}

/**
 * @param {Object} ctx
 *   ctx.issue       - GitLab issue
 *   ctx.notes       - notes array
 *   ctx.timeStats   - {time_estimate, total_time_spent} seconds
 *   ctx.assigneeName - string
 */
export function draftStructuredReply(ctx) {
  const recent = takeRecent(ctx.notes, 5);
  const blob = recent.map((n) => n.body || "").join("\n");
  const hints = extractHints(blob);

  const completed = hints.completed.length > 0
    ? hints.completed.slice(0, 3).map((s) => `  - ${s}`).join("\n")
    : "  - <fill in what's been finished since the last update>";
  const inProgress = hints.inProgress.length > 0
    ? hints.inProgress.slice(0, 3).map((s) => `  - ${s}`).join("\n")
    : "  - <fill in the current focus>";
  const blockers = hints.blocked.length > 0
    ? hints.blocked.slice(0, 3).map((s) => `  - ${s}`).join("\n")
    : "  - None";

  const spent = secondsToHours(ctx.timeStats?.total_time_spent);
  const estimate = secondsToHours(ctx.timeStats?.time_estimate);
  const remaining = estimate > 0 ? Math.max(0, estimate - spent) : null;

  const eta = ctx.issue?.due_date
    ? ctx.issue.due_date
    : remaining !== null
    ? `~${remaining}h of work remaining (date TBD)`
    : "TBD";

  const nextAction = inferNextAction(ctx, hints);

  const progressLine = (() => {
    const total = Math.max(1, hints.completed.length + hints.inProgress.length + hints.blocked.length);
    const pct = Math.round((hints.completed.length / total) * 100);
    if (Number.isFinite(pct) && pct > 0) return `~${pct}% of recent activity is completed work`;
    return "Update pending";
  })();

  return [
    "## Status update",
    "",
    `**Progress:** ${progressLine}`,
    "",
    "**Completed:**",
    completed,
    "",
    "**In Progress:**",
    inProgress,
    "",
    "**Blockers:**",
    blockers,
    "",
    `**Effort Spent:** ${spent > 0 ? `${spent}h` : "<fill in>"}`,
    `**Remaining Effort:** ${remaining !== null ? `${remaining}h` : "<fill in>"}`,
    `**ETA:** ${eta}`,
    `**Next Action:** ${nextAction}`,
    "",
    `_Drafted automatically by the GitLab Governance Assistant — please review before posting._`,
  ].join("\n");
}

function inferNextAction(ctx, hints) {
  if (hints.blocked.length > 0) {
    return "Unblock the items listed above (owner + deadline needed).";
  }
  if (hints.inProgress.length > 0) {
    return `Continue: ${truncate(hints.inProgress[0], 100)}`;
  }
  if (ctx.issue?.state === "opened" && !ctx.issue?.assignee && !ctx.issue?.assignees?.length) {
    return "Assign an owner.";
  }
  return "<fill in the single next concrete step>";
}

/**
 * Build a minimal payload to send to the optional AI backend. We strip the
 * project URL, member directory, and any tokens. Only what's needed to write
 * a reply.
 */
export function buildAIPayload(ctx) {
  return {
    template: "progress-update",
    title: ctx.issue?.title || "",
    labels: ctx.issue?.labels || [],
    dueDate: ctx.issue?.due_date || null,
    recentComments: takeRecent(ctx.notes, 5).map((n) => ({
      author: n.author?.name || "user",
      createdAt: n.created_at,
      body: n.body || "",
    })),
    timeStats: ctx.timeStats || null,
  };
}
