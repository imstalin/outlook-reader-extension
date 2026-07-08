import fs from "node:fs";
import { checkIssueGovernance } from "../src/engine/governance.js";
import {
  scoreCandidate,
  bucketIssues,
  rankCandidates,
  classifyStatus,
} from "../src/engine/scoring.js";
import { draftStructuredReply } from "../src/engine/reply-templates.js";
import { computePlanEffortSchedule } from "../src/engine/sla.js";

const issue = JSON.parse(
  fs.readFileSync(new URL("./sample-issue.json", import.meta.url))
);
const notes = JSON.parse(
  fs.readFileSync(new URL("./sample-notes.json", import.meta.url))
);
const members = JSON.parse(
  fs.readFileSync(new URL("./sample-members.json", import.meta.url))
);

console.log("\n=== Governance ===");
const gov = checkIssueGovernance(issue, notes, { staleThresholdDays: 2 });
console.log("score:", gov.score);
for (const f of gov.findings)
  console.log(` ${f.ok ? "✔" : "✘"} ${f.label}`);

console.log("\n=== Scoring (synthetic workload) ===");
const ctx = { issueLabels: issue.labels, ownerHistory: new Map() };
const workloads = members
  .filter((m) => !m.bot)
  .map((m, idx) => {
    // Synthesize each candidate's open work so we can see different statuses.
    const open = Array.from({ length: idx + 1 }, (_, i) => ({
      state: "opened",
      labels: i === 0 ? ["backend"] : ["frontend"],
      updated_at: new Date(Date.now() - i * 86400000).toISOString(),
      due_date: null,
    }));
    return { member: m, workload: { ...bucketIssues(open), openMRs: [] } };
  });

const scored = workloads.map(({ member, workload }) =>
  scoreCandidate(member, workload, ctx)
);
const top = rankCandidates(scored, 3);
for (const c of top) {
  console.log(
    ` ${c.member.username.padEnd(8)} score=${String(c.score).padStart(3)} ${c.status.padEnd(15)} :: ${c.reason}`
  );
}

console.log("\n=== Draft reply ===");
console.log(draftStructuredReply({ issue, notes, timeStats: issue.time_stats }));

console.log("\n=== Plan / Effort / SLA ===");
const now = Date.now();
const mockIssues = [
  { ...issue, web_url: "https://x/-/issues/42", created_at: new Date(now - 30 * 86400000).toISOString() },
  {
    iid: 43, title: "Fix login spinner", web_url: "https://x/-/issues/43",
    labels: ["critical"], due_date: new Date(now - 86400000).toISOString().slice(0, 10),
    created_at: new Date(now - 5 * 86400000).toISOString(),
    updated_at: new Date(now - 86400000).toISOString(),
    state: "opened", time_stats: { time_estimate: 7200, total_time_spent: 14400 },
    milestone: { title: "Sprint 21", due_date: "2026-06-30" },
    assignees: [{ name: "Aisha", username: "aisha" }],
  },
  {
    iid: 44, title: "Onboarding flow polish", web_url: "https://x/-/issues/44",
    labels: ["p2", "frontend"], due_date: null,
    created_at: new Date(now - 14 * 86400000).toISOString(),
    updated_at: new Date(now - 7 * 86400000).toISOString(),
    state: "opened", time_stats: { time_estimate: 0, total_time_spent: 0 },
    milestone: null, assignees: [],
  },
];
const report = computePlanEffortSchedule(mockIssues, { now });
console.log("Total issues:", report.totalIssues);
console.log("Effort:", { estH: report.effort.totalEstimateH, spentH: report.effort.totalSpentH, variancePct: report.effort.variancePct, overBudget: report.effort.overBudget.length, noEstimate: report.effort.noEstimate.length });
console.log("Schedule overdue:", report.schedule.overdue.length, "noDueDate:", report.schedule.noDueDate.length);
console.log("Milestones:", report.schedule.byMilestone.map(m => `${m.title}: ${m.total} open / ${m.overdue} overdue`));
console.log("SLA applied:", report.sla.appliedTickets, "ok:", report.sla.ok, "atRisk:", report.sla.atRisk.length, "breached:", report.sla.breached.length);
console.log("SLA by priority:", report.sla.byPriority.map(p => `${p.priority}: ok=${p.ok} atRisk=${p.atRisk} breached=${p.breached}`));
