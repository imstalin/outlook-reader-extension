/**
 * Availability scoring engine.
 *
 * Each member gets a 0..100 score using the following weights:
 *
 *   Workload          30%
 *   Skill match       25%
 *   Priority fit      15%
 *   Overdue penalty   15%
 *   Blocker penalty   10%
 *   Past ownership     5%
 *
 * All sub-scores are normalised to 0..1 before being weighted. The sub-score
 * shape is intentionally deterministic so the same input always yields the
 * same recommendation — that matters for trust in an EM tool.
 */

export const WEIGHTS = Object.freeze({
  workload: 0.3,
  skill: 0.25,
  priority: 0.15,
  overdue: 0.15,
  blocker: 0.1,
  ownership: 0.05,
});

const CRITICAL_LABELS = ["critical", "p0", "priority::critical", "severity::critical"];
const HIGH_LABELS = ["high", "p1", "priority::high", "severity::high"];
const BLOCKED_LABELS = ["blocked", "status::blocked", "needs-info"];

function clamp01(n) {
  if (Number.isNaN(n) || !Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(1, n));
}

function hasAny(labels = [], candidates = []) {
  const set = new Set(labels.map((l) => l.toLowerCase()));
  return candidates.some((c) => set.has(c.toLowerCase()));
}

function daysSince(iso) {
  if (!iso) return null;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return null;
  return (Date.now() - t) / (1000 * 60 * 60 * 24);
}

/**
 * Classify a member's coarse availability bucket.
 */
export function classifyStatus(workload) {
  const overdueCritical = (workload.overdueIssues || []).some((i) =>
    hasAny(i.labels, CRITICAL_LABELS)
  );
  const longBlocked = (workload.blockedIssues || []).filter(
    (i) => (daysSince(i.updated_at) || 0) > 3
  ).length;
  if (overdueCritical || longBlocked > 0) return "Not recommended";

  const active = (workload.activeIssues || []).length;
  if (active <= 3) return "Available";
  if (active <= 6) return "Busy";
  return "Overloaded";
}

/**
 * @param {Object} member        - {id, username, name}
 * @param {Object} workload      - prefetched workload from gitlab-api
 * @param {Object} context       - ticket context (labels, priority, ownerHistory)
 */
export function scoreCandidate(member, workload, context) {
  const active = workload.activeIssues || [];
  const overdue = workload.overdueIssues || [];
  const blocked = workload.blockedIssues || [];
  const mrs = workload.openMRs || [];
  const ticketLabels = (context.issueLabels || []).map((l) => l.toLowerCase());

  // 1) Workload: fewer active items + open MRs is better.
  //    Saturation at 10 combined items.
  const load = active.length + mrs.length * 0.5;
  const workloadScore = clamp01(1 - load / 10);

  // 2) Skill match: overlap between ticket labels and labels the user has
  //    recently worked on (active + recently closed). We approximate "skill"
  //    by label overlap weighted by frequency.
  const labelFreq = new Map();
  for (const issue of [...active, ...overdue, ...blocked]) {
    for (const lbl of issue.labels || []) {
      const key = lbl.toLowerCase();
      labelFreq.set(key, (labelFreq.get(key) || 0) + 1);
    }
  }
  let overlap = 0;
  for (const lbl of ticketLabels) {
    if (labelFreq.has(lbl)) overlap += Math.min(3, labelFreq.get(lbl));
  }
  const denom = Math.max(1, ticketLabels.length * 2);
  const skillScore = clamp01(overlap / denom);

  // 3) Priority fit: critical tickets should go to members with light load,
  //    no overdue critical, and recent activity. High tickets are similar but
  //    less strict.
  const isCritical = hasAny(ticketLabels, CRITICAL_LABELS);
  const isHigh = hasAny(ticketLabels, HIGH_LABELS);
  let priorityScore = 0.6;
  if (isCritical) {
    priorityScore = clamp01(workloadScore - overdue.length * 0.2);
  } else if (isHigh) {
    priorityScore = clamp01(0.5 + workloadScore * 0.5 - overdue.length * 0.1);
  }

  // 4) Overdue penalty: each overdue issue subtracts. Critical overdue is fatal.
  const overdueCritical = overdue.some((i) => hasAny(i.labels, CRITICAL_LABELS));
  const overdueScore = overdueCritical
    ? 0
    : clamp01(1 - overdue.length / 3);

  // 5) Blocker penalty: blocked tickets older than 3 days are heavily penalised.
  const longBlocked = blocked.filter(
    (i) => (daysSince(i.updated_at) || 0) > 3
  ).length;
  const blockerScore = clamp01(1 - longBlocked / 2);

  // 6) Past ownership: did this member close similar (label-matched) issues
  //    recently? context.ownerHistory is a Map<userId, number>.
  const ownershipCount = context.ownerHistory?.get?.(member.id) || 0;
  const ownershipScore = clamp01(ownershipCount / 5);

  const weighted =
    workloadScore * WEIGHTS.workload +
    skillScore * WEIGHTS.skill +
    priorityScore * WEIGHTS.priority +
    overdueScore * WEIGHTS.overdue +
    blockerScore * WEIGHTS.blocker +
    ownershipScore * WEIGHTS.ownership;

  const status = classifyStatus(workload);

  const reasonParts = [];
  if (status === "Not recommended") reasonParts.push("Has overdue critical or long-blocked work");
  else if (status === "Available") reasonParts.push(`Available (${active.length} active)`);
  else if (status === "Busy") reasonParts.push(`Busy (${active.length} active)`);
  else reasonParts.push(`Overloaded (${active.length} active)`);

  if (skillScore > 0.5) reasonParts.push("Strong label-skill overlap");
  else if (skillScore > 0.2) reasonParts.push("Some label overlap");

  if (isCritical && overdueCritical) reasonParts.push("⚠ Has an overdue critical ticket");
  if (longBlocked > 0) reasonParts.push(`⚠ ${longBlocked} blocked ticket(s) >3 days`);
  if (ownershipCount > 0) reasonParts.push(`Has closed ${ownershipCount} similar ticket(s)`);

  return {
    member,
    score: Math.round(weighted * 100),
    status,
    breakdown: {
      workload: Math.round(workloadScore * 100),
      skill: Math.round(skillScore * 100),
      priority: Math.round(priorityScore * 100),
      overdue: Math.round(overdueScore * 100),
      blocker: Math.round(blockerScore * 100),
      ownership: Math.round(ownershipScore * 100),
    },
    counts: {
      active: active.length,
      overdue: overdue.length,
      blocked: blocked.length,
      mrs: mrs.length,
    },
    reason: reasonParts.join(" • "),
  };
}

/**
 * Rank candidates and return top N. Members flagged "Not recommended" are
 * pushed to the bottom regardless of raw score so the EM doesn't accidentally
 * pick one off the top of the list.
 */
export function rankCandidates(scored, limit = 3) {
  return [...scored]
    .sort((a, b) => {
      const aBad = a.status === "Not recommended" ? 1 : 0;
      const bBad = b.status === "Not recommended" ? 1 : 0;
      if (aBad !== bBad) return aBad - bBad;
      return b.score - a.score;
    })
    .slice(0, limit);
}

/**
 * Bucket member issues into active / overdue / blocked.
 *
 * An issue is "overdue" if it has a due_date in the past and is still open.
 * An issue is "blocked" if it has a blocked-style label OR has been idle for
 * more than the configured stale threshold (default 2 working days).
 */
export function bucketIssues(issues, { staleDays = 2 } = {}) {
  const activeIssues = [];
  const overdueIssues = [];
  const blockedIssues = [];
  const now = Date.now();
  for (const issue of issues || []) {
    if (issue.state !== "opened") continue;
    activeIssues.push(issue);
    if (
      issue.due_date &&
      new Date(issue.due_date).getTime() < now
    ) {
      overdueIssues.push(issue);
    }
    const isBlockedLabel = hasAny(issue.labels, BLOCKED_LABELS);
    const isStale = (daysSince(issue.updated_at) || 0) > staleDays;
    if (isBlockedLabel || isStale) blockedIssues.push(issue);
  }
  return { activeIssues, overdueIssues, blockedIssues };
}
