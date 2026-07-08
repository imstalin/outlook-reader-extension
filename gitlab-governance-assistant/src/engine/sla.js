/**
 * SLA + effort + schedule analytics.
 *
 * One-shot computation over the open-issue list of a project:
 *   - Effort adherence: time_estimate vs total_time_spent per ticket
 *   - Schedule:         due-date buckets + milestone roll-ups
 *   - SLA:              time-in-flight vs the resolution target for the
 *                       ticket's priority/severity label
 *
 * The defaults are reasonable for most engineering orgs; the user can tweak
 * them in the popup later by passing a different `slaRules` to compute().
 *
 * All times are in hours unless stated otherwise.
 */

export const DEFAULT_SLA_RULES = Object.freeze([
  // matchers are case-insensitive substring matches against any of the ticket's labels
  { priority: "P0 / Critical",   match: ["critical", "p0", "severity::critical", "priority::critical"], resolutionHours: 24,  responseHours: 4 },
  { priority: "P1 / High",       match: ["p1", "high", "severity::high", "priority::high"],             resolutionHours: 72,  responseHours: 24 },
  { priority: "P2 / Medium",     match: ["p2", "medium", "severity::medium", "priority::medium"],       resolutionHours: 168, responseHours: 24 },
  { priority: "P3 / Low",        match: ["p3", "low", "severity::low", "priority::low"],                resolutionHours: 720, responseHours: 72 },
]);

const HOUR = 1000 * 60 * 60;
const DAY = HOUR * 24;

function classifyDueBucket(issue, now = Date.now()) {
  if (!issue.due_date) return "noDueDate";
  const due = new Date(issue.due_date + "T00:00:00Z").getTime();
  if (Number.isNaN(due)) return "noDueDate";
  const deltaDays = (due - now) / DAY;
  if (deltaDays < 0) return "overdue";
  if (deltaDays < 3) return "dueIn3";
  if (deltaDays < 7) return "dueIn7";
  if (deltaDays < 30) return "dueIn30";
  return "dueLater";
}

function matchSlaRule(labels, rules) {
  const lower = (labels || []).map((l) => String(l).toLowerCase());
  for (const rule of rules) {
    if (rule.match.some((needle) => lower.includes(needle.toLowerCase()))) {
      return rule;
    }
  }
  return null;
}

function computeSlaStatus(issue, rule, now = Date.now()) {
  if (!rule) return { applied: false };
  const created = new Date(issue.created_at).getTime();
  if (Number.isNaN(created)) return { applied: false };
  const elapsedHours = (now - created) / HOUR;
  const ratio = elapsedHours / rule.resolutionHours;

  let status = "ok";
  if (ratio >= 1) status = "breached";
  else if (ratio >= 0.75) status = "at_risk";

  return {
    applied: true,
    priority: rule.priority,
    elapsedHours: Math.round(elapsedHours * 10) / 10,
    targetHours: rule.resolutionHours,
    ratio,
    status,
  };
}

function secondsToHours(s) {
  if (!s || s <= 0) return 0;
  return Math.round((s / 3600) * 10) / 10;
}

/**
 * @param {Array<Object>} issues - GitLab open issues with time_stats + due_date + milestone + labels
 * @param {Object} opts
 *   opts.slaRules: override default SLA rules
 *   opts.now: epoch ms (for testing)
 */
export function computePlanEffortSchedule(issues, opts = {}) {
  const rules = opts.slaRules || DEFAULT_SLA_RULES;
  const now = opts.now ?? Date.now();

  const effort = {
    totalEstimateH: 0,
    totalSpentH: 0,
    overBudget: [],     // tickets where spent > estimate
    underBudget: [],    // tickets where spent < estimate * 0.5 with estimate > 0
    noEstimate: [],     // tickets with no estimate
    ticketsWithEstimate: 0,
  };

  const schedule = {
    overdue: [],
    dueIn3: [],
    dueIn7: [],
    dueIn30: [],
    dueLater: [],
    noDueDate: [],
    byMilestone: new Map(), // title -> {title, due_date, total, overdue, completed:0}
  };

  const sla = {
    appliedTickets: 0,
    ok: 0,
    atRisk: [],
    breached: [],
    byPriority: new Map(), // rule.priority -> {priority, total, ok, atRisk, breached}
  };

  for (const issue of issues) {
    const estimate = secondsToHours(issue.time_stats?.time_estimate);
    const spent = secondsToHours(issue.time_stats?.total_time_spent);
    if (estimate > 0) {
      effort.ticketsWithEstimate += 1;
      effort.totalEstimateH += estimate;
      effort.totalSpentH += spent;
      if (spent > estimate) {
        effort.overBudget.push({
          iid: issue.iid,
          title: issue.title,
          web_url: issue.web_url,
          estimateH: estimate,
          spentH: spent,
          variancePct: Math.round(((spent - estimate) / estimate) * 100),
        });
      } else if (spent > 0 && spent < estimate * 0.5) {
        effort.underBudget.push({
          iid: issue.iid,
          title: issue.title,
          web_url: issue.web_url,
          estimateH: estimate,
          spentH: spent,
        });
      }
    } else {
      effort.noEstimate.push({
        iid: issue.iid,
        title: issue.title,
        web_url: issue.web_url,
      });
    }

    // ----- schedule buckets -----
    const bucket = classifyDueBucket(issue, now);
    schedule[bucket].push({
      iid: issue.iid,
      title: issue.title,
      web_url: issue.web_url,
      due_date: issue.due_date || null,
      assignees: (issue.assignees || []).map((a) => a.username || a.name),
      labels: issue.labels || [],
    });

    if (issue.milestone?.title) {
      const key = issue.milestone.title;
      if (!schedule.byMilestone.has(key)) {
        schedule.byMilestone.set(key, {
          title: key,
          due_date: issue.milestone.due_date || null,
          state: issue.milestone.state || null,
          total: 0,
          overdue: 0,
        });
      }
      const m = schedule.byMilestone.get(key);
      m.total += 1;
      if (bucket === "overdue") m.overdue += 1;
    }

    // ----- SLA -----
    const rule = matchSlaRule(issue.labels, rules);
    if (rule) {
      sla.appliedTickets += 1;
      const status = computeSlaStatus(issue, rule, now);
      if (!sla.byPriority.has(rule.priority)) {
        sla.byPriority.set(rule.priority, {
          priority: rule.priority,
          targetHours: rule.resolutionHours,
          total: 0,
          ok: 0,
          atRisk: 0,
          breached: 0,
        });
      }
      const b = sla.byPriority.get(rule.priority);
      b.total += 1;
      const slim = {
        iid: issue.iid,
        title: issue.title,
        web_url: issue.web_url,
        priority: rule.priority,
        elapsedHours: status.elapsedHours,
        targetHours: status.targetHours,
        ratio: status.ratio,
      };
      if (status.status === "breached") {
        b.breached += 1;
        sla.breached.push(slim);
      } else if (status.status === "at_risk") {
        b.atRisk += 1;
        sla.atRisk.push(slim);
      } else {
        b.ok += 1;
        sla.ok += 1;
      }
    }
  }

  effort.variancePct =
    effort.totalEstimateH > 0
      ? Math.round(
          ((effort.totalSpentH - effort.totalEstimateH) /
            effort.totalEstimateH) *
            100
        )
      : 0;

  // Sort lists for nicer UI defaults.
  effort.overBudget.sort((a, b) => b.variancePct - a.variancePct);
  effort.overBudget = effort.overBudget.slice(0, 50);
  effort.underBudget = effort.underBudget.slice(0, 50);
  effort.noEstimate = effort.noEstimate.slice(0, 100);

  schedule.overdue.sort((a, b) =>
    String(a.due_date || "").localeCompare(String(b.due_date || ""))
  );
  schedule.dueIn3.sort((a, b) =>
    String(a.due_date || "").localeCompare(String(b.due_date || ""))
  );

  sla.atRisk.sort((a, b) => b.ratio - a.ratio);
  sla.breached.sort((a, b) => b.ratio - a.ratio);

  return {
    effort,
    schedule: {
      ...schedule,
      byMilestone: [...schedule.byMilestone.values()].sort((a, b) => {
        // overdue first, then by due_date asc
        if ((b.overdue > 0) !== (a.overdue > 0))
          return (b.overdue > 0 ? 1 : 0) - (a.overdue > 0 ? 1 : 0);
        return String(a.due_date || "9999").localeCompare(
          String(b.due_date || "9999")
        );
      }),
    },
    sla: {
      ...sla,
      byPriority: [...sla.byPriority.values()],
    },
    totalIssues: issues.length,
    appliedRules: rules,
  };
}

export const _internal = { classifyDueBucket, matchSlaRule, computeSlaStatus };
