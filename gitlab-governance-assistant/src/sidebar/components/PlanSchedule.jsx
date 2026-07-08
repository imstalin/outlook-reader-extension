import { useState } from "react";
import { Section } from "./Section.jsx";

function TicketLink({ t, right }) {
  return (
    <li
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: 6,
        padding: "4px 0",
        borderBottom: "1px dashed var(--border)",
      }}
    >
      <a
        href={t.web_url}
        target="_blank"
        rel="noopener noreferrer"
        style={{
          fontSize: 12,
          color: "var(--fg)",
          textDecoration: "none",
          flex: 1,
          overflow: "hidden",
          textOverflow: "ellipsis",
          whiteSpace: "nowrap",
        }}
        title={t.title}
      >
        <span className="muted">#{t.iid}</span> {t.title}
      </a>
      {right ? (
        <span style={{ fontSize: 11, flexShrink: 0 }}>{right}</span>
      ) : null}
    </li>
  );
}

function StatRow({ label, value, hint, tone }) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "baseline",
        padding: "4px 0",
        borderBottom: "1px dashed var(--border)",
      }}
    >
      <span style={{ fontSize: 12 }}>{label}</span>
      <span
        style={{
          fontSize: 13,
          fontWeight: 600,
          color:
            tone === "ok"
              ? "var(--ok)"
              : tone === "warn"
              ? "var(--warn)"
              : tone === "error"
              ? "var(--error)"
              : "var(--fg)",
        }}
        title={hint}
      >
        {value}
      </span>
    </div>
  );
}

function EffortBlock({ effort }) {
  const variance = effort.variancePct;
  const varianceTone =
    variance > 20 ? "error" : variance > 5 ? "warn" : variance < -20 ? "warn" : "ok";
  return (
    <details open style={{ marginTop: 8 }}>
      <summary style={{ fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
        Effort adherence
      </summary>
      <StatRow
        label="Total estimated"
        value={`${effort.totalEstimateH}h`}
        hint="Sum of time_estimate across open issues"
      />
      <StatRow
        label="Total time spent"
        value={`${effort.totalSpentH}h`}
        hint="Sum of total_time_spent across open issues"
      />
      <StatRow
        label="Variance"
        value={`${variance > 0 ? "+" : ""}${variance}%`}
        tone={varianceTone}
        hint="Spent vs estimate; positive = over budget"
      />
      <StatRow
        label="With an estimate"
        value={`${effort.ticketsWithEstimate}`}
      />
      <StatRow
        label="Missing estimate"
        value={`${effort.noEstimate.length}`}
        tone={effort.noEstimate.length > 0 ? "warn" : "ok"}
      />
      <StatRow
        label="Over budget"
        value={`${effort.overBudget.length}`}
        tone={effort.overBudget.length > 0 ? "error" : "ok"}
      />

      {effort.overBudget.length > 0 ? (
        <details style={{ marginTop: 6 }}>
          <summary style={{ fontSize: 12, cursor: "pointer", color: "var(--error)" }}>
            Show over-budget tickets ({effort.overBudget.length})
          </summary>
          <ul style={{ listStyle: "none", margin: "4px 0 0 0", padding: 0 }}>
            {effort.overBudget.map((t) => (
              <TicketLink
                key={t.iid}
                t={t}
                right={
                  <span className="badge error" title={`${t.spentH}h spent vs ${t.estimateH}h estimated`}>
                    +{t.variancePct}%
                  </span>
                }
              />
            ))}
          </ul>
        </details>
      ) : null}

      {effort.noEstimate.length > 0 ? (
        <details style={{ marginTop: 6 }}>
          <summary style={{ fontSize: 12, cursor: "pointer", color: "var(--warn)" }}>
            Show tickets missing an estimate ({effort.noEstimate.length})
          </summary>
          <ul style={{ listStyle: "none", margin: "4px 0 0 0", padding: 0 }}>
            {effort.noEstimate.map((t) => (
              <TicketLink key={t.iid} t={t} />
            ))}
          </ul>
        </details>
      ) : null}
    </details>
  );
}

function ScheduleBlock({ schedule }) {
  const buckets = [
    { key: "overdue", label: "Overdue", tone: "error" },
    { key: "dueIn3", label: "Due in ≤3 days", tone: "error" },
    { key: "dueIn7", label: "Due in 4–7 days", tone: "warn" },
    { key: "dueIn30", label: "Due in 8–30 days", tone: "ok" },
    { key: "dueLater", label: "Due >30 days", tone: "ok" },
    { key: "noDueDate", label: "No due date", tone: "warn" },
  ];
  return (
    <details open style={{ marginTop: 8 }}>
      <summary style={{ fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
        Schedule
      </summary>
      {buckets.map((b) => {
        const arr = schedule[b.key] || [];
        return (
          <StatRow
            key={b.key}
            label={b.label}
            value={arr.length}
            tone={arr.length === 0 ? "ok" : b.tone}
          />
        );
      })}

      {(schedule.overdue.length > 0 || schedule.dueIn3.length > 0) ? (
        <details style={{ marginTop: 6 }} open>
          <summary style={{ fontSize: 12, cursor: "pointer", color: "var(--error)" }}>
            At-risk tickets ({schedule.overdue.length + schedule.dueIn3.length})
          </summary>
          <ul style={{ listStyle: "none", margin: "4px 0 0 0", padding: 0 }}>
            {[...schedule.overdue, ...schedule.dueIn3].slice(0, 50).map((t) => (
              <TicketLink
                key={`s-${t.iid}`}
                t={t}
                right={
                  <span
                    className={`badge ${
                      schedule.overdue.includes(t) ? "error" : "warn"
                    }`}
                  >
                    {t.due_date || "—"}
                  </span>
                }
              />
            ))}
          </ul>
        </details>
      ) : null}

      {schedule.byMilestone.length > 0 ? (
        <details style={{ marginTop: 6 }}>
          <summary style={{ fontSize: 12, cursor: "pointer", fontWeight: 600 }}>
            By milestone ({schedule.byMilestone.length})
          </summary>
          <div>
            {schedule.byMilestone.map((m) => (
              <div
                key={m.title}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  padding: "4px 0",
                  borderBottom: "1px dashed var(--border)",
                  fontSize: 12,
                }}
              >
                <div>
                  <strong>{m.title}</strong>
                  {m.due_date ? (
                    <span className="muted"> · due {m.due_date}</span>
                  ) : null}
                </div>
                <div style={{ display: "flex", gap: 4 }}>
                  <span className="badge">{m.total} open</span>
                  {m.overdue > 0 ? (
                    <span className="badge error">
                      {m.overdue} overdue
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        </details>
      ) : null}
    </details>
  );
}

function SlaBlock({ sla }) {
  if (sla.appliedTickets === 0) {
    return (
      <details style={{ marginTop: 8 }}>
        <summary style={{ fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
          SLA
        </summary>
        <div className="muted" style={{ fontSize: 12, padding: "6px 0" }}>
          No tickets carry a priority/severity label that matches the default
          SLA rules (critical, p0/p1/p2/p3, high/medium/low). Add a priority
          label to your tickets to start tracking SLA.
        </div>
      </details>
    );
  }
  return (
    <details open style={{ marginTop: 8 }}>
      <summary style={{ fontSize: 12, fontWeight: 600, cursor: "pointer" }}>
        SLA (resolution time vs target)
      </summary>
      <StatRow
        label="Tickets matched to an SLA"
        value={sla.appliedTickets}
      />
      <StatRow
        label="Within target"
        value={sla.ok}
        tone="ok"
      />
      <StatRow
        label="At risk (≥75% of window used)"
        value={sla.atRisk.length}
        tone={sla.atRisk.length === 0 ? "ok" : "warn"}
      />
      <StatRow
        label="Breached"
        value={sla.breached.length}
        tone={sla.breached.length === 0 ? "ok" : "error"}
      />

      <details style={{ marginTop: 6 }}>
        <summary style={{ fontSize: 12, cursor: "pointer", fontWeight: 600 }}>
          By priority
        </summary>
        {sla.byPriority.map((p) => (
          <div
            key={p.priority}
            style={{
              display: "flex",
              justifyContent: "space-between",
              padding: "4px 0",
              borderBottom: "1px dashed var(--border)",
              fontSize: 12,
            }}
          >
            <div>
              <strong>{p.priority}</strong>
              <span className="muted">
                {" "}
                · target {p.targetHours}h
              </span>
            </div>
            <div style={{ display: "flex", gap: 4 }}>
              <span className="badge ok">ok {p.ok}</span>
              {p.atRisk > 0 ? (
                <span className="badge warn">at risk {p.atRisk}</span>
              ) : null}
              {p.breached > 0 ? (
                <span className="badge error">breached {p.breached}</span>
              ) : null}
            </div>
          </div>
        ))}
      </details>

      {sla.breached.length > 0 ? (
        <details open style={{ marginTop: 6 }}>
          <summary style={{ fontSize: 12, cursor: "pointer", color: "var(--error)" }}>
            Breached tickets ({sla.breached.length})
          </summary>
          <ul style={{ listStyle: "none", margin: "4px 0 0 0", padding: 0 }}>
            {sla.breached.map((t) => (
              <TicketLink
                key={`brk-${t.iid}`}
                t={t}
                right={
                  <span className="badge error" title={`${t.elapsedHours}h elapsed vs ${t.targetHours}h target`}>
                    {Math.round(t.ratio * 100)}%
                  </span>
                }
              />
            ))}
          </ul>
        </details>
      ) : null}

      {sla.atRisk.length > 0 ? (
        <details style={{ marginTop: 6 }}>
          <summary style={{ fontSize: 12, cursor: "pointer", color: "var(--warn)" }}>
            At-risk tickets ({sla.atRisk.length})
          </summary>
          <ul style={{ listStyle: "none", margin: "4px 0 0 0", padding: 0 }}>
            {sla.atRisk.map((t) => (
              <TicketLink
                key={`atr-${t.iid}`}
                t={t}
                right={
                  <span className="badge warn">
                    {Math.round(t.ratio * 100)}%
                  </span>
                }
              />
            ))}
          </ul>
        </details>
      ) : null}
    </details>
  );
}

export function PlanSchedule({ data, busy, onLoad }) {
  const [showRules, setShowRules] = useState(false);
  return (
    <Section
      title="Plan, effort & SLA"
      right={
        <button className="ghost" disabled={busy} onClick={onLoad}>
          {busy ? <span className="spinner" /> : data ? "Refresh" : "Load"}
        </button>
      }
    >
      {!data ? (
        <div className="muted">
          Aggregates every open issue in this project into effort adherence,
          schedule buckets, and SLA status against priority labels. One scan
          shows you what's at risk this week, this month, and across
          milestones.
        </div>
      ) : (
        <>
          <div className="muted" style={{ marginBottom: 4 }}>
            {data.totalIssues} open issue(s) scanned.
            {" "}
            <button
              type="button"
              className="ghost"
              style={{ padding: "0 4px", fontSize: 11 }}
              onClick={() => setShowRules((v) => !v)}
            >
              {showRules ? "hide" : "show"} SLA rules
            </button>
          </div>
          {showRules ? (
            <div
              style={{
                fontSize: 11,
                background: "var(--card)",
                borderRadius: 6,
                padding: 8,
                marginBottom: 8,
              }}
            >
              {data.appliedRules.map((r) => (
                <div key={r.priority} style={{ marginBottom: 2 }}>
                  <strong>{r.priority}</strong>: resolution {r.resolutionHours}h
                  · matches{" "}
                  {r.match.map((m) => (
                    <span key={m} className="badge" style={{ marginRight: 3 }}>
                      {m}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          ) : null}

          <EffortBlock effort={data.effort} />
          <ScheduleBlock schedule={data.schedule} />
          <SlaBlock sla={data.sla} />
        </>
      )}
    </Section>
  );
}
