/**
 * Governance rules engine.
 *
 * Inspects an issue or merge request and reports:
 *   - which mandatory fields are present / missing
 *   - whether the latest activity is "vague" (working on it / checking / will update / done)
 *   - whether activity has gone stale (default 2 working days)
 *   - what extra fields a critical ticket needs (RCA, recovery plan, etc.)
 *
 * The output drives both the UI checklist and the auto-generated governance
 * comment that an EM can post with one click.
 */

const VAGUE_PATTERNS = [
  /^working on it[.\s!]*$/i,
  /^checking[.\s!]*$/i,
  /^will update[.\s!]*$/i,
  /^done[.\s!]*$/i,
  /^(?:in\s+)?progress[.\s!]*$/i,
  /^update soon[.\s!]*$/i,
  /^update later[.\s!]*$/i,
  /^no update[.\s!]*$/i,
];

const CRITICAL_LABELS = new Set(
  ["critical", "p0", "priority::critical", "severity::critical"].map((l) =>
    l.toLowerCase()
  )
);

const CRITICAL_REQUIRED_SECTIONS = [
  { key: "rca", labels: ["RCA", "Root cause"] },
  { key: "recovery", labels: ["Recovery plan", "Mitigation"] },
  { key: "nextUpdate", labels: ["Next update"] },
  { key: "escalation", labels: ["Escalation owner", "Escalation"] },
];

function hasCriticalLabel(labels = []) {
  return labels.some((l) => CRITICAL_LABELS.has(String(l).toLowerCase()));
}

function isVague(text = "") {
  const trimmed = text.trim();
  if (trimmed.length < 30) {
    if (VAGUE_PATTERNS.some((p) => p.test(trimmed))) return true;
    // a 1-3 word comment is almost never a real update
    if (trimmed.split(/\s+/).length <= 3) return true;
  }
  return false;
}

function workingDaysBetween(fromMs, toMs, workingDays) {
  if (!fromMs || !toMs || toMs < fromMs) return 0;
  const set = new Set((workingDays || []).map((d) => d.toLowerCase()));
  const dayNames = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  let count = 0;
  const cursor = new Date(fromMs);
  cursor.setHours(0, 0, 0, 0);
  const end = new Date(toMs);
  while (cursor < end) {
    cursor.setDate(cursor.getDate() + 1);
    const name = dayNames[cursor.getDay()];
    if (set.has(name)) count += 1;
  }
  return count;
}

/**
 * @param {Object} issue   - GitLab issue object (with labels, assignees, due_date, milestone, time_stats)
 * @param {Array}  notes   - notes array from /issues/:iid/notes
 * @param {Object} opts    - {workingDays, staleThresholdDays}
 */
export function checkIssueGovernance(issue, notes = [], opts = {}) {
  const findings = [];
  const required = {
    assignee: (issue.assignees?.length || 0) > 0 || !!issue.assignee,
    estimate: !!(issue.time_stats?.time_estimate && issue.time_stats.time_estimate > 0),
    priority: (issue.labels || []).some((l) =>
      /^(?:priority::|p[0-3]\b|severity::)/i.test(l)
    ),
    dueDate: !!issue.due_date,
    latestUpdate: !!(notes && notes.length > 0),
  };

  for (const [k, ok] of Object.entries(required)) {
    findings.push({
      key: k,
      label: humanizeKey(k),
      ok,
    });
  }

  // Staleness: most recent user-authored note (skip system notes).
  const userNotes = (notes || []).filter((n) => !n.system);
  const lastNote = userNotes[userNotes.length - 1];
  const lastActivityMs = lastNote
    ? new Date(lastNote.created_at).getTime()
    : new Date(issue.updated_at).getTime();
  const stalenessDays = workingDaysBetween(
    lastActivityMs,
    Date.now(),
    opts.workingDays || ["Mon", "Tue", "Wed", "Thu", "Fri"]
  );
  const staleThreshold = opts.staleThresholdDays ?? 2;
  findings.push({
    key: "freshness",
    label: `Updated within ${staleThreshold} working day(s)`,
    ok: stalenessDays <= staleThreshold,
    detail: `last update ${stalenessDays} working day(s) ago`,
  });

  // Vague-update check on the most recent user comment.
  if (lastNote) {
    findings.push({
      key: "specificUpdate",
      label: "Latest update is specific (not 'working on it' etc.)",
      ok: !isVague(lastNote.body || ""),
    });
  }

  // Critical-only requirements: look for headings in description + comments.
  if (hasCriticalLabel(issue.labels)) {
    const haystack = [
      issue.description || "",
      ...userNotes.map((n) => n.body || ""),
    ]
      .join("\n")
      .toLowerCase();
    for (const section of CRITICAL_REQUIRED_SECTIONS) {
      const ok = section.labels.some((l) =>
        haystack.includes(l.toLowerCase())
      );
      findings.push({
        key: `critical_${section.key}`,
        label: `Critical: ${section.labels[0]}`,
        ok,
      });
    }
  }

  const score = Math.round(
    (findings.filter((f) => f.ok).length / findings.length) * 100
  );

  return {
    score,
    findings,
    missing: findings.filter((f) => !f.ok),
    isCritical: hasCriticalLabel(issue.labels),
    stalenessDays,
  };
}

/**
 * Governance rules for merge requests.
 */
export function checkMergeRequestGovernance(mr, notes = []) {
  const findings = [];
  const description = mr.description || "";
  findings.push({
    key: "linkedIssue",
    label: "Linked issue (Closes #...)",
    ok: /closes\s+#\d+/i.test(description) ||
      /resolves\s+#\d+/i.test(description) ||
      /related\s+to\s+#\d+/i.test(description),
  });
  findings.push({
    key: "reviewer",
    label: "Reviewer assigned",
    ok: (mr.reviewers?.length || 0) > 0,
  });
  findings.push({
    key: "testEvidence",
    label: "Test evidence in description",
    ok: /test|coverage|qa|verified|manual\s+test|screenshot|video/i.test(
      description
    ),
  });
  findings.push({
    key: "clearDescription",
    label: "Description is non-trivial",
    ok: description.trim().length >= 80,
  });
  const score = Math.round(
    (findings.filter((f) => f.ok).length / findings.length) * 100
  );
  return { score, findings, missing: findings.filter((f) => !f.ok) };
}

/**
 * Build a governance comment based on missing fields.
 *
 * The output is plain Markdown so it renders nicely in GitLab. The text is
 * deterministic — same input, same comment.
 */
export function buildGovernanceComment({
  type = "issue",
  governance,
  assigneeUsername,
  reason,
}) {
  const missing = governance.missing.map((m) => m.label);
  const lines = [];
  lines.push("**Governance check — automated by GitLab Governance Assistant**");
  lines.push("");
  lines.push(`Health score: **${governance.score}/100**`);
  if (assigneeUsername) {
    lines.push(`Recommended assignee: @${assigneeUsername}`);
    if (reason) lines.push(`Why: ${reason}`);
  }
  if (missing.length > 0) {
    lines.push("");
    lines.push("**Action required — missing or invalid fields:**");
    for (const m of missing) lines.push(`- [ ] ${m}`);
  } else {
    lines.push("");
    lines.push("All governance checks pass ✔");
  }
  lines.push("");
  lines.push(
    "_This comment was generated by an extension running locally. Edit before saving if anything looks wrong._"
  );
  if (type === "mr") {
    lines[0] = "**Governance check (MR) — automated**";
  }
  return lines.join("\n");
}

function humanizeKey(key) {
  switch (key) {
    case "assignee": return "Assignee set";
    case "estimate": return "Time estimate set";
    case "priority": return "Priority label set";
    case "dueDate": return "Due date set";
    case "latestUpdate": return "Has at least one update";
    default: return key;
  }
}

export const _internal = { isVague, workingDaysBetween, hasCriticalLabel };
