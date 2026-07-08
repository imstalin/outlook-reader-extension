import { useState } from "react";
import { AiAssistant } from "./components/AiAssistant";
import { DailyView } from "./components/DailyView";
import { ExtractionStatus } from "./components/ExtractionStatus";
import {
  ConflictWarnings,
  ProductivitySummaryPanel,
} from "./components/ProductivitySummary";
import { SettingsPage } from "./components/SettingsPage";
import { WeeklyView } from "./components/WeeklyView";
import { useCalendar } from "./hooks/useCalendar";

export function App() {
  const {
    extraction,
    settings,
    tabInfo,
    loading,
    error,
    aiResult,
    aiLoading,
    viewMode,
    setViewMode,
    search,
    setSearch,
    dailyMeetings,
    summary,
    weekSummary,
    refresh,
    runAiAction,
    saveSettings,
  } = useCalendar();

  const [showSettings, setShowSettings] = useState(false);

  if (!settings) {
    return <div className="app loading">Loading…</div>;
  }

  if (showSettings) {
    return (
      <div className="app">
        <SettingsPage
          settings={settings}
          onSave={saveSettings}
          onClose={() => setShowSettings(false)}
        />
      </div>
    );
  }

  return (
    <div className="app">
      <header className="app-header">
        <h1>Calendar Reader</h1>
        <div className="app-header__actions">
          <button
            type="button"
            className="btn btn--primary btn--sm"
            disabled={loading}
            onClick={() => void refresh(false)}
          >
            Refresh
          </button>
          <button
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={loading}
            onClick={() => void refresh(true)}
            title="Fallback manual scan of visible page"
          >
            Scan visible
          </button>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={() => setShowSettings(true)}
          >
            Settings
          </button>
        </div>
      </header>

      <ExtractionStatus
        extraction={extraction}
        tabInfo={tabInfo}
        loading={loading}
        error={error}
      />

      <div className="toolbar">
        <div className="view-toggle">
          <button
            type="button"
            className={viewMode === "daily" ? "active" : ""}
            onClick={() => setViewMode("daily")}
          >
            Daily
          </button>
          <button
            type="button"
            className={viewMode === "weekly" ? "active" : ""}
            onClick={() => setViewMode("weekly")}
          >
            Weekly
          </button>
        </div>
        <input
          type="search"
          className="search-input"
          placeholder="Filter meetings…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <ProductivitySummaryPanel summary={summary} />
      <ConflictWarnings conflicts={summary.conflicts} />

      {viewMode === "daily" ? (
        <DailyView
          meetings={dailyMeetings}
          summary={summary}
          allMeetings={extraction?.meetings ?? []}
          workStart={settings.schedule.workDayStartMinutes}
          workEnd={settings.schedule.workDayEndMinutes}
          minFocus={settings.schedule.minFocusBlockMinutes}
        />
      ) : (
        <WeeklyView week={weekSummary} />
      )}

      <AiAssistant
        loading={aiLoading}
        result={aiResult}
        onAction={(action) => void runAiAction(action)}
      />
    </div>
  );
}
