import { useMemo, useState } from "react";
import { Section } from "./Section.jsx";

function statusClass(status) {
  if (status === "Available") return "ok";
  if (status === "Busy") return "warn";
  if (status === "Overloaded") return "error";
  if (status === "Not recommended") return "error";
  return "";
}

function daysAgo(iso) {
  if (!iso) return null;
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms)) return null;
  return Math.round(ms / 86400000);
}

function TicketRow({ ticket, kind }) {
  const overdue =
    ticket.due_date && new Date(ticket.due_date).getTime() < Date.now();
  const updated = daysAgo(ticket.updated_at);
  return (
    <li
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "flex-start",
        gap: 8,
        padding: "4px 0",
        borderBottom: "1px dashed var(--border)",
      }}
    >
      <a
        href={ticket.web_url}
        target="_blank"
        rel="noopener noreferrer"
        style={{
          fontSize: 12,
          color: "var(--fg)",
          textDecoration: "none",
          flex: 1,
        }}
        title={ticket.title}
      >
        <span className="muted">#{ticket.iid}</span>{" "}
        {ticket.title.length > 80
          ? ticket.title.slice(0, 79) + "…"
          : ticket.title}
      </a>
      <span style={{ display: "flex", gap: 4, flexShrink: 0 }}>
        {kind === "mr" ? <span className="badge accent">MR</span> : null}
        {overdue ? <span className="badge error">overdue</span> : null}
        {updated != null ? (
          <span
            className="badge"
            title={ticket.updated_at}
            style={{ fontSize: 10 }}
          >
            {updated}d
          </span>
        ) : null}
      </span>
    </li>
  );
}

function MemberCard({ row, defaultOpen }) {
  const [open, setOpen] = useState(!!defaultOpen);
  const { member, status, counts } = row;
  const hasAny =
    counts.active + counts.overdue + counts.blocked + counts.mrs > 0;
  return (
    <div className="candidate" style={{ paddingBottom: open ? 10 : 8 }}>
      <div
        className="candidate-head"
        style={{ cursor: "pointer" }}
        onClick={() => setOpen((v) => !v)}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1 }}>
          {member.avatar_url ? (
            <img
              src={member.avatar_url}
              alt=""
              width={24}
              height={24}
              style={{ borderRadius: "50%", flexShrink: 0 }}
            />
          ) : (
            <div
              style={{
                width: 24,
                height: 24,
                borderRadius: "50%",
                background: "var(--card)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 11,
                fontWeight: 600,
                color: "var(--muted)",
                flexShrink: 0,
              }}
            >
              {member.name?.slice(0, 1) || "?"}
            </div>
          )}
          <div>
            <div className="candidate-name">{member.name}</div>
            <div className="muted">@{member.username}</div>
          </div>
        </div>
        <div style={{ textAlign: "right", flexShrink: 0 }}>
          <div className={`badge ${statusClass(status)}`}>{status}</div>
          <div style={{ marginTop: 4 }}>
            <span className="muted" style={{ fontSize: 11 }}>
              {open ? "▾" : "▸"} {counts.active} active
            </span>
          </div>
        </div>
      </div>

      <div className="candidate-breakdown" style={{ marginTop: 6 }}>
        <span>active {counts.active}</span>
        {counts.overdue > 0 ? (
          <span className="badge error">overdue {counts.overdue}</span>
        ) : (
          <span>overdue 0</span>
        )}
        {counts.blocked > 0 ? (
          <span className="badge error">blocked {counts.blocked}</span>
        ) : (
          <span>blocked 0</span>
        )}
        <span>open MRs {counts.mrs}</span>
      </div>

      {row.error ? (
        <div className="error" style={{ marginTop: 6 }}>
          Could not load: {row.error}
        </div>
      ) : null}

      {open && hasAny ? (
        <div style={{ marginTop: 8 }}>
          {row.activeIssues.length > 0 ? (
            <details open>
              <summary
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  marginBottom: 4,
                }}
              >
                Active issues ({row.activeIssues.length})
              </summary>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {row.activeIssues.map((t) => (
                  <TicketRow key={t.iid} ticket={t} kind="issue" />
                ))}
              </ul>
            </details>
          ) : null}

          {row.overdueIssues.length > 0 ? (
            <details open>
              <summary
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: "var(--error)",
                  cursor: "pointer",
                  margin: "8px 0 4px 0",
                }}
              >
                Overdue ({row.overdueIssues.length})
              </summary>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {row.overdueIssues.map((t) => (
                  <TicketRow key={`o-${t.iid}`} ticket={t} kind="issue" />
                ))}
              </ul>
            </details>
          ) : null}

          {row.blockedIssues.length > 0 ? (
            <details>
              <summary
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: "var(--warn)",
                  cursor: "pointer",
                  margin: "8px 0 4px 0",
                }}
              >
                Blocked / stale ({row.blockedIssues.length})
              </summary>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {row.blockedIssues.map((t) => (
                  <TicketRow key={`b-${t.iid}`} ticket={t} kind="issue" />
                ))}
              </ul>
            </details>
          ) : null}

          {row.openMRs.length > 0 ? (
            <details>
              <summary
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  margin: "8px 0 4px 0",
                }}
              >
                Open MRs ({row.openMRs.length})
              </summary>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {row.openMRs.map((t) => (
                  <TicketRow key={`m-${t.iid}`} ticket={t} kind="mr" />
                ))}
              </ul>
            </details>
          ) : null}
        </div>
      ) : null}

      {open && !hasAny ? (
        <div className="muted" style={{ marginTop: 6, fontSize: 12 }}>
          No open issues or MRs in this project.
        </div>
      ) : null}
    </div>
  );
}

export function ProjectMembers({ data, busy, onRefresh }) {
  const [filter, setFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [hideEmpty, setHideEmpty] = useState(true);

  const visible = useMemo(() => {
    if (!data?.members) return [];
    const q = filter.trim().toLowerCase();
    return data.members.filter((row) => {
      if (q) {
        const hay = `${row.member.name} @${row.member.username}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (statusFilter !== "all" && row.status !== statusFilter) return false;
      if (hideEmpty) {
        const total =
          row.counts.active +
          row.counts.overdue +
          row.counts.blocked +
          row.counts.mrs;
        if (total === 0) return false;
      }
      return true;
    });
  }, [data, filter, statusFilter, hideEmpty]);

  return (
    <Section
      title="Project members"
      right={
        <button className="ghost" disabled={busy} onClick={onRefresh}>
          {busy ? <span className="spinner" /> : data ? "Refresh" : "Load"}
        </button>
      }
    >
      {!data ? (
        <div className="muted">
          Lists every active project member with their current workload (issues
          + MRs scoped to this project). Click <strong>Load</strong>.
        </div>
      ) : (
        <>
          <div className="muted" style={{ marginBottom: 8 }}>
            {data.totals.memberCount} member(s) · {data.totals.totalActive} active
            · {data.totals.totalOverdue} overdue · {data.totals.totalBlocked} blocked
            · {data.totals.totalMRs} open MR(s)
          </div>

          <div className="row" style={{ gap: 6, marginBottom: 8 }}>
            <input
              type="text"
              placeholder="Filter by name / username…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              style={{
                flex: 1,
                padding: "6px 8px",
                fontSize: 12,
                border: "1px solid var(--border)",
                borderRadius: 6,
              }}
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{
                padding: "6px 8px",
                fontSize: 12,
                border: "1px solid var(--border)",
                borderRadius: 6,
                background: "#fff",
              }}
            >
              <option value="all">All statuses</option>
              <option value="Available">Available</option>
              <option value="Busy">Busy</option>
              <option value="Overloaded">Overloaded</option>
              <option value="Not recommended">Not recommended</option>
            </select>
          </div>

          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: 12,
              color: "var(--muted)",
              marginBottom: 8,
            }}
          >
            <input
              type="checkbox"
              checked={hideEmpty}
              onChange={(e) => setHideEmpty(e.target.checked)}
            />
            Hide members with no work in this project
          </label>

          {visible.length === 0 ? (
            <div className="empty">No members match.</div>
          ) : (
            <div style={{ maxHeight: 480, overflowY: "auto" }}>
              {visible.map((row) => (
                <MemberCard key={row.member.id} row={row} />
              ))}
            </div>
          )}
        </>
      )}
    </Section>
  );
}
