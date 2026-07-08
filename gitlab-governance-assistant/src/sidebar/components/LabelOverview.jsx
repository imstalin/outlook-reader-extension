import { useMemo, useState } from "react";
import { Section } from "./Section.jsx";

function isLight(hex) {
  if (!hex || !hex.startsWith("#") || hex.length < 7) return true;
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 140;
}

function LabelChip({ name, color }) {
  const bg = color || "#e5e7eb";
  const fg = isLight(bg) ? "#1f2937" : "#ffffff";
  return (
    <span
      className="badge"
      style={{
        background: bg,
        color: fg,
        border: `1px solid ${bg}`,
      }}
      title={name}
    >
      {name}
    </span>
  );
}

export function LabelOverview({ data, busy, onRefresh }) {
  const [filter, setFilter] = useState("");
  const [hideZeroUnassigned, setHideZeroUnassigned] = useState(false);
  const [sortBy, setSortBy] = useState("total");

  const visible = useMemo(() => {
    if (!data?.labels) return [];
    const q = filter.trim().toLowerCase();
    let rows = data.labels;
    if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q));
    if (hideZeroUnassigned) rows = rows.filter((r) => r.unassigned > 0);
    rows = [...rows].sort((a, b) => {
      if (sortBy === "unassigned") return b.unassigned - a.unassigned;
      if (sortBy === "overdue") return b.overdue - a.overdue;
      return b.total - a.total;
    });
    return rows;
  }, [data, filter, hideZeroUnassigned, sortBy]);

  return (
    <Section
      title="Project labels"
      right={
        <button className="ghost" disabled={busy} onClick={onRefresh}>
          {busy ? <span className="spinner" /> : data ? "Refresh" : "Load"}
        </button>
      }
    >
      {!data ? (
        <div className="muted">
          Shows how many open tickets carry each label, how many are
          unassigned, and who owns the bulk. Click <strong>Load</strong>.
        </div>
      ) : (
        <>
          <div className="muted" style={{ marginBottom: 8 }}>
            {data.totals.openIssues} open issue(s) across {data.totals.uniqueLabels} label(s).
            {data.totals.unlabeled.total > 0 ? (
              <>
                {" "}
                <strong>{data.totals.unlabeled.total}</strong> unlabeled
                {data.totals.unlabeled.unassigned > 0
                  ? ` (${data.totals.unlabeled.unassigned} unassigned)`
                  : ""}
                .
              </>
            ) : null}
          </div>

          <div className="row" style={{ gap: 6, marginBottom: 8 }}>
            <input
              type="text"
              placeholder="Filter labels…"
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
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              style={{
                padding: "6px 8px",
                fontSize: 12,
                border: "1px solid var(--border)",
                borderRadius: 6,
                background: "#fff",
              }}
              title="Sort"
            >
              <option value="total">Most tickets</option>
              <option value="unassigned">Most unassigned</option>
              <option value="overdue">Most overdue</option>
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
              checked={hideZeroUnassigned}
              onChange={(e) => setHideZeroUnassigned(e.target.checked)}
            />
            Hide labels with 0 unassigned
          </label>

          {visible.length === 0 ? (
            <div className="empty">No labels match.</div>
          ) : (
            <div style={{ maxHeight: 360, overflowY: "auto" }}>
              {visible.map((row) => {
                const pctUnassigned = row.total
                  ? Math.round((row.unassigned / row.total) * 100)
                  : 0;
                return (
                  <div
                    key={row.name}
                    style={{
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                      padding: 8,
                      marginBottom: 6,
                      background: "#fff",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <LabelChip name={row.name} color={row.color} />
                      <span className="muted" style={{ fontSize: 11 }}>
                        {row.total} open
                      </span>
                    </div>
                    <div className="score-bar" style={{ marginTop: 6 }}>
                      <span
                        style={{
                          width: `${pctUnassigned}%`,
                          background:
                            pctUnassigned > 50
                              ? "#ef4444"
                              : pctUnassigned > 20
                              ? "#f59e0b"
                              : "#22c55e",
                        }}
                      />
                    </div>
                    <div
                      className="candidate-breakdown"
                      style={{ marginTop: 6 }}
                    >
                      <span className="badge ok">assigned {row.assigned}</span>
                      <span
                        className={`badge ${
                          row.unassigned > 0 ? "warn" : ""
                        }`}
                      >
                        unassigned {row.unassigned}
                      </span>
                      {row.overdue > 0 ? (
                        <span className="badge error">overdue {row.overdue}</span>
                      ) : null}
                      {row.blocked > 0 ? (
                        <span className="badge error">blocked {row.blocked}</span>
                      ) : null}
                    </div>
                    {row.byUser.length > 0 ? (
                      <div className="muted" style={{ fontSize: 11, marginTop: 6 }}>
                        Top owners:{" "}
                        {row.byUser
                          .map((u) => `${u.name} (${u.count})`)
                          .join(" • ")}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </Section>
  );
}
