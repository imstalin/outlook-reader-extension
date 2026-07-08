import { useCallback, useEffect, useRef, useState } from "react";
import { bg, page, onUrlChange } from "./bridge.js";
import { Section } from "./components/Section.jsx";
import { TicketHealth } from "./components/TicketHealth.jsx";
import { AssigneeSuggestions } from "./components/AssigneeSuggestions.jsx";
import { ReplyPanel } from "./components/ReplyPanel.jsx";
import { GovernancePanel } from "./components/GovernancePanel.jsx";
import { LabelOverview } from "./components/LabelOverview.jsx";
import { ProjectMembers } from "./components/ProjectMembers.jsx";
import { StaleTickets } from "./components/StaleTickets.jsx";
import { PlanSchedule } from "./components/PlanSchedule.jsx";

export function App() {
  const [url, setUrl] = useState("");
  const [settings, setSettings] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [suggestions, setSuggestions] = useState(null);
  const [reply, setReply] = useState("");
  const [replySource, setReplySource] = useState(null);
  const [governanceComment, setGovernanceComment] = useState("");
  const [pendingAssignment, setPendingAssignment] = useState(null);
  const [pendingPost, setPendingPost] = useState(false);
  const [labelData, setLabelData] = useState(null);
  const [membersData, setMembersData] = useState(null);
  const [staleData, setStaleData] = useState(null);
  const [staleCloseResult, setStaleCloseResult] = useState(null);
  const [planData, setPlanData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ type: "info", text: "" });
  const insertedToastTimer = useRef(null);

  // Initial url + listen for SPA navigations.
  useEffect(() => {
    page("getUrl").then((r) => r?.ok && setUrl(r.url)).catch(() => {});
    return onUrlChange((u) => setUrl(u));
  }, []);

  // Pull settings to know whether AI is enabled.
  useEffect(() => {
    chrome.storage.sync.get(null, (s) => setSettings(s));
    const listener = (changes, area) => {
      if (area === "sync") {
        chrome.storage.sync.get(null, (s) => setSettings(s));
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }, []);

  const clearStatusAfter = useCallback((ms = 4000) => {
    clearTimeout(insertedToastTimer.current);
    insertedToastTimer.current = setTimeout(() => setStatus({ type: "info", text: "" }), ms);
  }, []);

  const runAnalyze = useCallback(async () => {
    if (!url) return;
    setBusy(true);
    setStatus({ type: "info", text: "Analyzing ticket..." });
    try {
      const data = await bg("analyzeTicket", { url });
      setAnalysis(data);
      setStatus({ type: "ok", text: `Loaded ${data.kind === "issue" ? "issue" : "merge request"} #${data.parsed.iid}` });
      clearStatusAfter();
    } catch (e) {
      setStatus({ type: "error", text: e.message });
    } finally {
      setBusy(false);
    }
  }, [url, clearStatusAfter]);

  const runSuggestAssignees = useCallback(async () => {
    if (!url) return;
    setBusy(true);
    setStatus({ type: "info", text: "Fetching member workloads (this may take a few seconds)..." });
    try {
      const data = await bg("suggestAssignees", { url });
      setSuggestions(data);
      setStatus({ type: "ok", text: `Scored ${data.allCount} member(s).` });
      clearStatusAfter();
    } catch (e) {
      setStatus({ type: "error", text: e.message });
    } finally {
      setBusy(false);
    }
  }, [url, clearStatusAfter]);

  const runSuggestReply = useCallback(
    async (useAI) => {
      if (!url) return;
      setBusy(true);
      setStatus({ type: "info", text: useAI ? "Drafting reply via AI backend..." : "Drafting structured reply..." });
      try {
        const data = await bg("suggestReply", { url, useAI: !!useAI });
        setReply(data.reply);
        setReplySource(data.source);
        setStatus({ type: "ok", text: "Reply drafted. Review before inserting." });
        clearStatusAfter();
      } catch (e) {
        setStatus({ type: "error", text: e.message });
      } finally {
        setBusy(false);
      }
    },
    [url, clearStatusAfter]
  );

  const runInsertReply = useCallback(async () => {
    if (!reply) return;
    try {
      const r = await page("insertReply", { text: reply });
      if (r?.ok) {
        setStatus({ type: "ok", text: "Reply inserted into GitLab comment box." });
      } else {
        setStatus({ type: "error", text: r?.error || "Could not insert." });
      }
      clearStatusAfter();
    } catch (e) {
      setStatus({ type: "error", text: e.message });
    }
  }, [reply, clearStatusAfter]);

  const runBuildGovernanceComment = useCallback(async () => {
    if (!url) return;
    setBusy(true);
    setStatus({ type: "info", text: "Building governance comment..." });
    try {
      const top = suggestions?.top?.[0];
      const data = await bg("buildGovernanceComment", {
        url,
        assigneeUsername: top?.member?.username,
        reason: top?.reason,
      });
      setGovernanceComment(data.body);
      setStatus({ type: "ok", text: "Governance comment ready. Review before posting." });
      clearStatusAfter();
    } catch (e) {
      setStatus({ type: "error", text: e.message });
    } finally {
      setBusy(false);
    }
  }, [url, suggestions, clearStatusAfter]);

  const runAssign = useCallback(
    async (candidate) => {
      if (!candidate) return;
      setBusy(true);
      setStatus({ type: "info", text: `Assigning to @${candidate.member.username}...` });
      try {
        await bg("assignTicket", {
          url,
          userId: candidate.member.id,
          username: candidate.member.username,
          confirmed: true,
        });
        setPendingAssignment(null);
        setStatus({
          type: "ok",
          text: `Assigned to @${candidate.member.username}. Refresh GitLab to see the change.`,
        });
        // Re-run analysis so the sidebar reflects the new assignee.
        await runAnalyze();
      } catch (e) {
        setStatus({ type: "error", text: e.message });
      } finally {
        setBusy(false);
      }
    },
    [url, runAnalyze]
  );

  const runPlanSchedule = useCallback(async () => {
    if (!url) return;
    setBusy(true);
    setStatus({ type: "info", text: "Scanning project for plan/effort/SLA stats…" });
    try {
      const data = await bg("planEffortSchedule", { url });
      setPlanData(data);
      setStatus({
        type: "ok",
        text: `Loaded ${data.totalIssues} open issue(s).`,
      });
      clearStatusAfter();
    } catch (e) {
      setStatus({ type: "error", text: e.message });
    } finally {
      setBusy(false);
    }
  }, [url, clearStatusAfter]);

  const runFindStale = useCallback(
    async (opts) => {
      if (!url) return;
      setBusy(true);
      setStaleCloseResult(null);
      setStatus({ type: "info", text: "Scanning project for stale tickets…" });
      try {
        const data = await bg("findStaleTickets", { url, ...opts });
        setStaleData(data);
        setStatus({
          type: "ok",
          text: `Found ${data.stale.length} stale ticket(s) of ${data.totalChecked} open.`,
        });
        clearStatusAfter();
      } catch (e) {
        setStatus({ type: "error", text: e.message });
      } finally {
        setBusy(false);
      }
    },
    [url, clearStatusAfter]
  );

  const runCloseStale = useCallback(
    async ({ iids, comment }) => {
      if (!url || !iids || iids.length === 0) return;
      setBusy(true);
      setStatus({ type: "info", text: `Closing ${iids.length} ticket(s)…` });
      try {
        const result = await bg("closeStaleTickets", {
          url,
          iids,
          comment,
          confirmed: true,
        });
        setStaleCloseResult(result);
        // Refresh the stale list so closed tickets disappear.
        const remaining = staleData?.stale?.filter(
          (t) => !result.results.find((r) => r.ok && r.iid === t.iid)
        );
        if (staleData) setStaleData({ ...staleData, stale: remaining || [] });
        setStatus({
          type: result.failureCount > 0 ? "error" : "ok",
          text: `Closed ${result.successCount}, failed ${result.failureCount}.`,
        });
        clearStatusAfter(6000);
      } catch (e) {
        setStatus({ type: "error", text: e.message });
      } finally {
        setBusy(false);
      }
    },
    [url, staleData, clearStatusAfter]
  );

  const runMembersWorkload = useCallback(async () => {
    if (!url) return;
    setBusy(true);
    setStatus({ type: "info", text: "Fetching workload for every member (may take a few seconds)…" });
    try {
      const data = await bg("projectMembersWorkload", { url });
      setMembersData(data);
      setStatus({
        type: "ok",
        text: `Loaded ${data.totals.memberCount} member(s).`,
      });
      clearStatusAfter();
    } catch (e) {
      setStatus({ type: "error", text: e.message });
    } finally {
      setBusy(false);
    }
  }, [url, clearStatusAfter]);

  const runLabelOverview = useCallback(async () => {
    if (!url) return;
    setBusy(true);
    setStatus({ type: "info", text: "Fetching all open issues in this project…" });
    try {
      const data = await bg("labelOverview", { url });
      setLabelData(data);
      setStatus({
        type: "ok",
        text: `Loaded ${data.totals.openIssues} open issue(s) across ${data.totals.uniqueLabels} label(s).`,
      });
      clearStatusAfter();
    } catch (e) {
      setStatus({ type: "error", text: e.message });
    } finally {
      setBusy(false);
    }
  }, [url, clearStatusAfter]);

  const runPostGovernance = useCallback(async () => {
    if (!governanceComment) return;
    setBusy(true);
    setStatus({ type: "info", text: "Posting governance comment..." });
    try {
      await bg("postGovernanceComment", {
        url,
        body: governanceComment,
        confirmed: true,
      });
      setPendingPost(false);
      setStatus({ type: "ok", text: "Governance comment posted." });
      clearStatusAfter();
    } catch (e) {
      setStatus({ type: "error", text: e.message });
    } finally {
      setBusy(false);
    }
  }, [url, governanceComment, clearStatusAfter]);

  const supported = /\/-\/(issues|work_items|merge_requests)\/\d+/.test(
    url || ""
  );
  const configured = !!(settings && settings.baseUrl && settings.token);
  const isIssue = analysis?.kind === "issue";

  return (
    <div>
      <header className="app-header">
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1>GitLab Governance Assistant</h1>
          <div className="subtitle">
            {supported ? "Detected GitLab ticket" : "Open a GitLab issue or MR"}
          </div>
        </div>
        <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
          <button
            className="ghost"
            title="Open settings popup"
            onClick={() => {
              try {
                chrome.runtime.openOptionsPage();
              } catch {
                setStatus({
                  type: "info",
                  text: "Click the extension toolbar icon to open settings.",
                });
              }
            }}
          >
            Settings
          </button>
          <button
            className="ghost"
            title="Hide sidebar (Alt+Shift+G also toggles)"
            onClick={() => page("closeSidebar")}
            aria-label="Hide sidebar"
          >
            Hide
          </button>
          <button
            className="ghost"
            title="Hide sidebar AND the orange launcher pill for this tab"
            onClick={() => page("hideLauncher")}
            aria-label="Hide GGA on this tab"
          >
            Hide all
          </button>
        </div>
      </header>

      {!configured ? (
        <div className="confirm-banner">
          GitLab base URL and personal access token are not configured. Open the
          extension popup (click the toolbar icon) and add them.
        </div>
      ) : null}

      {status.text ? (
        <div className={status.type === "error" ? "error" : status.type === "ok" ? "ok" : "muted"} style={{ marginBottom: 10 }}>
          {status.text}
        </div>
      ) : null}

      <div className="btn-row">
        <button className="primary" disabled={!configured || !supported || busy} onClick={runAnalyze}>
          {busy && !analysis ? <span className="spinner" /> : "Analyze ticket"}
        </button>
        <button disabled={!configured || !supported || !isIssue || busy} onClick={runSuggestAssignees}>
          Suggest assignee
        </button>
        <button disabled={!configured || !supported || busy} onClick={() => runSuggestReply(false)}>
          Suggest reply
        </button>
        <button disabled={!configured || !supported || busy} onClick={runBuildGovernanceComment}>
          Build governance comment
        </button>
        <button disabled={!configured || !supported || busy} onClick={runLabelOverview}>
          Project labels
        </button>
        <button disabled={!configured || !supported || busy} onClick={runMembersWorkload}>
          Project members
        </button>
        <button disabled={!configured || !supported || busy} onClick={runPlanSchedule}>
          Plan &amp; SLA
        </button>
        <button
          disabled={!configured || !supported || busy}
          onClick={() =>
            document
              .getElementById("gga-stale-anchor")
              ?.scrollIntoView({ behavior: "smooth", block: "start" })
          }
        >
          Stale cleanup
        </button>
      </div>

      {!analysis ? (
        <Section title="Workflow">
          <ol style={{ paddingLeft: 18, margin: 0, fontSize: 12, color: "#374151", lineHeight: 1.7 }}>
            <li>Open a GitLab issue or merge request.</li>
            <li>Click <strong>Analyze ticket</strong> to load the ticket and run governance checks.</li>
            <li>For issues, click <strong>Suggest assignee</strong> to score project members on workload, skill match, priority fit, overdue load, blocker load, and past ownership.</li>
            <li>Click <strong>Suggest reply</strong> to draft a structured status update.</li>
            <li>Click <strong>Insert into GitLab</strong> to drop the draft into the comment box (you still press Comment yourself).</li>
            <li>Use <strong>Build governance comment</strong> + <strong>Post to ticket</strong> to leave a checklist comment for the assignee.</li>
          </ol>
        </Section>
      ) : (
        <TicketHealth analysis={analysis} />
      )}

      {isIssue ? (
        <AssigneeSuggestions
          suggestions={suggestions}
          onAssign={runAssign}
          pendingAssignment={pendingAssignment}
          setPendingAssignment={setPendingAssignment}
          busy={busy}
        />
      ) : null}

      <ReplyPanel
        reply={reply}
        setReply={setReply}
        source={replySource}
        busy={busy}
        onSuggest={() => runSuggestReply(false)}
        onSuggestAI={() => runSuggestReply(true)}
        onInsert={runInsertReply}
        aiEnabled={!!settings?.enableAIBackend && !!settings?.aiBackendUrl}
      />

      <GovernancePanel
        governanceComment={governanceComment}
        setGovernanceComment={setGovernanceComment}
        busy={busy}
        onBuild={runBuildGovernanceComment}
        onPost={runPostGovernance}
        pendingPost={pendingPost}
        setPendingPost={setPendingPost}
      />

      <LabelOverview
        data={labelData}
        busy={busy}
        onRefresh={runLabelOverview}
      />

      <ProjectMembers
        data={membersData}
        busy={busy}
        onRefresh={runMembersWorkload}
      />

      <PlanSchedule
        data={planData}
        busy={busy}
        onLoad={runPlanSchedule}
      />

      <div id="gga-stale-anchor" />
      <StaleTickets
        data={staleData}
        busy={busy}
        onFind={runFindStale}
        onClose={runCloseStale}
        lastResult={staleCloseResult}
      />
    </div>
  );
}
