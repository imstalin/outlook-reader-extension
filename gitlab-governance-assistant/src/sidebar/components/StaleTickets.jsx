import { useEffect, useMemo, useState } from "react";
import { Section } from "./Section.jsx";

const DEFAULT_COMMENT = `Closing this ticket as it has had no activity in the last {days} days. If this work is still relevant, please reopen and leave a comment explaining the next step.

This action was performed via the GitLab Governance Assistant.`;

function parseLabels(text) {
  return (text || "")
    .split(",")
    .map((l) => l.trim())
    .filter(Boolean);
}

export function StaleTickets({ data, busy, onFind, onClose, lastResult }) {
  const [thresholdDays, setThresholdDays] = useState(14);
  const [requireText, setRequireText] = useState("");
  const [excludeText, setExcludeText] = useState("");
  const [comment, setComment] = useState(DEFAULT_COMMENT);
  const [selected, setSelected] = useState(() => new Set());
  const [confirming, setConfirming] = useState(false);

  // Whenever new search data lands, default to ALL stale tickets selected
  // so the EM doesn't have to hand-tick each one. They can untick the few
  // they want to keep open.
  useEffect(() => {
    if (data?.stale) {
      setSelected(new Set(data.stale.map((t) => t.iid)));
    }
    setConfirming(false);
  }, [data]);

  const allSelected = useMemo(() => {
    if (!data?.stale?.length) return false;
    return data.stale.every((t) => selected.has(t.iid));
  }, [data, selected]);

  const toggle = (iid) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(iid)) next.delete(iid);
      else next.add(iid);
      return next;
    });
  };

  const toggleAll = () => {
    if (!data?.stale) return;
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(data.stale.map((t) => t.iid)));
  };

  const handleFind = () => {
    onFind({
      thresholdDays: Number(thresholdDays) || 14,
      requireAnyLabel: parseLabels(requireText),
      excludeLabels: parseLabels(excludeText),
    });
  };

  const handleClose = () => {
    const iids = [...selected];
    const finalComment = (comment || "").replace(
      "{days}",
      String(thresholdDays)
    );
    onClose({ iids, comment: finalComment });
    setConfirming(false);
  };

  return (
    <Section
      title="Stale ticket cleanup"
      right={
        data ? (
          <span className="muted">
            {data.stale.length} stale of {data.totalChecked}
          </span>
        ) : null
      }
    >
      <div className="muted" style={{ marginBottom: 8 }}>
        Find issues with no activity for N days, optionally filtered by labels,
        and close them with one confirmation. Nothing is sent to GitLab until
        you click <strong>Confirm close</strong>.
      </div>

      <div className="row" style={{ gap: 6, marginBottom: 6 }}>
        <div style={{ flex: "0 0 90px" }}>
          <label style={{ fontSize: 11, color: "var(--muted)" }}>Idle ≥ days</label>
          <input
            type="text"
            inputMode="numeric"
            value={String(thresholdDays)}
            onChange={(e) =>
              setThresholdDays(e.target.value.replace(/[^\d]/g, ""))
            }
            style={{
              width: "100%",
              padding: "6px 8px",
              fontSize: 12,
              border: "1px solid var(--border)",
              borderRadius: 6,
            }}
          />
        </div>
        <div style={{ flex: 1 }}>
          <label style={{ fontSize: 11, color: "var(--muted)" }}>
            Has any of (labels, comma-separated)
          </label>
          <input
            type="text"
            placeholder="e.g. needs-info, waiting-customer"
            value={requireText}
            onChange={(e) => setRequireText(e.target.value)}
            style={{
              width: "100%",
              padding: "6px 8px",
              fontSize: 12,
              border: "1px solid var(--border)",
              borderRadius: 6,
            }}
          />
        </div>
      </div>

      <label style={{ fontSize: 11, color: "var(--muted)" }}>
        Exclude any of (labels, comma-separated)
      </label>
      <input
        type="text"
        placeholder="e.g. critical, p0, do-not-close"
        value={excludeText}
        onChange={(e) => setExcludeText(e.target.value)}
        style={{
          width: "100%",
          padding: "6px 8px",
          fontSize: 12,
          border: "1px solid var(--border)",
          borderRadius: 6,
          marginBottom: 8,
        }}
      />

      <div className="btn-row">
        <button className="primary" disabled={busy} onClick={handleFind}>
          {busy && !data ? <span className="spinner" /> : "Find stale tickets"}
        </button>
      </div>

      {data ? (
        <>
          {data.stale.length === 0 ? (
            <div className="empty">
              No tickets idle ≥ {data.thresholdDays} day(s) match your filters.
            </div>
          ) : (
            <>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  fontSize: 12,
                  margin: "8px 0",
                }}
              >
                <input
                  type="checkbox"
                  checked={allSelected}
                  onChange={toggleAll}
                />
                Select all ({data.stale.length})
              </label>

              <div
                style={{
                  maxHeight: 320,
                  overflowY: "auto",
                  border: "1px solid var(--border)",
                  borderRadius: 6,
                }}
              >
                {data.stale.map((t) => (
                  <div
                    key={t.iid}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 8,
                      padding: "8px 10px",
                      borderBottom: "1px solid var(--border)",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(t.iid)}
                      onChange={() => toggle(t.iid)}
                      style={{ marginTop: 2 }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <a
                        href={t.web_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          fontSize: 12,
                          color: "var(--fg)",
                          textDecoration: "none",
                          display: "block",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={t.title}
                      >
                        <span className="muted">#{t.iid}</span> {t.title}
                      </a>
                      <div
                        className="candidate-breakdown"
                        style={{ marginTop: 4 }}
                      >
                        <span className="badge error">
                          idle {t.daysIdle}d
                        </span>
                        {t.assignees.length > 0 ? (
                          <span className="badge">
                            @{t.assignees.map((a) => a.username).join(", @")}
                          </span>
                        ) : (
                          <span className="badge warn">unassigned</span>
                        )}
                        {t.due_date ? (
                          <span className="badge">
                            due {t.due_date}
                          </span>
                        ) : null}
                        {t.labels.slice(0, 4).map((l) => (
                          <span key={l} className="badge">
                            {l}
                          </span>
                        ))}
                        {t.labels.length > 4 ? (
                          <span className="badge">
                            +{t.labels.length - 4}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <label style={{ fontSize: 11, color: "var(--muted)", marginTop: 10, display: "block" }}>
                Closing comment (posted on each ticket before close).
                Use <code>{"{days}"}</code> for the threshold.
              </label>
              <textarea
                className="reply"
                style={{ minHeight: 100 }}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Optional: a comment to post on each ticket before closing."
              />

              {confirming ? (
                <div className="confirm-banner" style={{ marginTop: 10 }}>
                  Close <strong>{selected.size}</strong> ticket(s)?{" "}
                  {comment.trim() ? (
                    <>A comment will be posted on each ticket first.</>
                  ) : (
                    <>No comment will be posted.</>
                  )}{" "}
                  This cannot be undone in bulk — you'd have to reopen each
                  ticket individually.
                  <div className="actions">
                    <button
                      className="primary"
                      disabled={busy || selected.size === 0}
                      onClick={handleClose}
                    >
                      Confirm close
                    </button>
                    <button
                      className="ghost"
                      disabled={busy}
                      onClick={() => setConfirming(false)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="btn-row" style={{ marginTop: 10 }}>
                  <button
                    className="danger"
                    disabled={busy || selected.size === 0}
                    onClick={() => setConfirming(true)}
                  >
                    Close {selected.size} selected ticket(s)…
                  </button>
                </div>
              )}
            </>
          )}
        </>
      ) : null}

      {lastResult ? (
        <div
          style={{
            marginTop: 10,
            padding: 8,
            border: `1px solid ${lastResult.failureCount > 0 ? "#fca5a5" : "#bbf7d0"}`,
            borderRadius: 6,
            background:
              lastResult.failureCount > 0 ? "#fef2f2" : "#ecfdf5",
            fontSize: 12,
          }}
        >
          Closed <strong>{lastResult.successCount}</strong> ticket(s).
          {lastResult.failureCount > 0 ? (
            <>
              {" "}
              <strong>{lastResult.failureCount}</strong> failed:
              <ul style={{ margin: "6px 0 0 16px", padding: 0 }}>
                {lastResult.results
                  .filter((r) => !r.ok)
                  .map((r) => (
                    <li key={r.iid}>
                      #{r.iid}: {r.error}
                    </li>
                  ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
    </Section>
  );
}
