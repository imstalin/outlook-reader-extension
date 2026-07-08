import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  AiAction,
  AiResponse,
  AppSettings,
  ExtractionResult,
} from "../../types/calendar";
import type { ActiveTabInfo } from "../../types/messages";
import { MSG } from "../../types/messages";
import { getWeekStart, todayIsoDate } from "../../content/utils/dateTime";
import { getMockMeetings, MOCK_EXTRACTION_META } from "../../utils/mockData";
import {
  buildProductivitySummary,
  buildWeekSummary,
  enrichMeetings,
} from "../../utils/scheduleGrouping";
import { sendMessage } from "../bridge";
import type { SettingsUpdate } from "../../types/settings";

export function useCalendar() {
  const [extraction, setExtraction] = useState<ExtractionResult | null>(null);
  const [settings, setSettingsState] = useState<AppSettings | null>(null);
  const [tabInfo, setTabInfo] = useState<ActiveTabInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<AiResponse | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [viewMode, setViewMode] = useState<"daily" | "weekly">("daily");
  const [search, setSearch] = useState("");

  const loadSettings = useCallback(async () => {
    const s = await sendMessage<AppSettings>({ type: MSG.GET_SETTINGS });
    setSettingsState(s);
    setViewMode(s.preferences.defaultView);
  }, []);

  const loadTabInfo = useCallback(async () => {
    const info = await sendMessage<ActiveTabInfo>({ type: MSG.GET_ACTIVE_TAB_INFO });
    setTabInfo(info);
  }, []);

  const applyMockIfEnabled = useCallback(
    (s: AppSettings | null): ExtractionResult | null => {
      if (!s?.preferences.useMockData) return null;
      return {
        ...MOCK_EXTRACTION_META,
        meetings: getMockMeetings(),
        extractedAt: new Date().toISOString(),
      };
    },
    []
  );

  const refresh = useCallback(
    async (manual = false) => {
      setLoading(true);
      setError(null);
      try {
        const s = settings ?? (await sendMessage<AppSettings>({ type: MSG.GET_SETTINGS }));
        if (s.preferences.useMockData) {
          setExtraction(applyMockIfEnabled(s));
          return;
        }
        const result = await sendMessage<ExtractionResult>({
          type: manual ? MSG.SCAN_VISIBLE : MSG.SCAN_CALENDAR,
          manual,
        });
        setExtraction(result);
      } catch (e) {
        const mock = applyMockIfEnabled(settings);
        if (mock && settings?.preferences.useMockData) {
          setExtraction(mock);
        } else {
          setError(e instanceof Error ? e.message : String(e));
        }
      } finally {
        setLoading(false);
        void loadTabInfo();
      }
    },
    [settings, applyMockIfEnabled, loadTabInfo]
  );

  useEffect(() => {
    void loadSettings();
    void loadTabInfo();
    void sendMessage<ExtractionResult | null>({ type: MSG.GET_LAST_EXTRACTION }).then(
      (cached: ExtractionResult | null) => {
        if (cached) setExtraction(cached);
      }
    );
  }, [loadSettings, loadTabInfo]);

  useEffect(() => {
    if (settings?.preferences.useMockData && !extraction) {
      setExtraction(applyMockIfEnabled(settings));
    }
  }, [settings, extraction, applyMockIfEnabled]);

  const meetings = extraction?.meetings ?? [];
  const today = todayIsoDate();

  const filteredMeetings = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return meetings;
    return meetings.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        m.organizer?.toLowerCase().includes(q) ||
        m.location?.toLowerCase().includes(q)
    );
  }, [meetings, search]);

  const dailyMeetings = useMemo(
    () => enrichMeetings(filteredMeetings, today),
    [filteredMeetings, today]
  );

  const summary = useMemo(
    () =>
      buildProductivitySummary(filteredMeetings, {
        date: today,
        workStart: settings?.schedule.workDayStartMinutes,
        workEnd: settings?.schedule.workDayEndMinutes,
        minFocusBlockMinutes: settings?.schedule.minFocusBlockMinutes,
      }),
    [filteredMeetings, today, settings]
  );

  const weekSummary = useMemo(() => {
    const weekStart = getWeekStart().toISOString().slice(0, 10);
    return buildWeekSummary(filteredMeetings, weekStart, {
      workStart: settings?.schedule.workDayStartMinutes,
      workEnd: settings?.schedule.workDayEndMinutes,
      minFocusBlockMinutes: settings?.schedule.minFocusBlockMinutes,
    });
  }, [filteredMeetings, settings]);


  const runAiAction = useCallback(
    async (action: AiAction, targetMeetingId?: string) => {
      setAiLoading(true);
      setError(null);
      try {
        const res = await sendMessage<AiResponse>({
          type: MSG.AI_ACTION,
          payload: {
            action,
            meetings: filteredMeetings,
            summary,
            weekSummary,
            targetMeetingId,
          },
        });
        setAiResult(res);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        setAiLoading(false);
      }
    },
    [filteredMeetings, summary, weekSummary]
  );

  const saveSettings = useCallback(async (partial: SettingsUpdate) => {
    const updated = await sendMessage<AppSettings>({
      type: MSG.SET_SETTINGS,
      payload: partial,
    });
    setSettingsState(updated);
    return updated;
  }, []);

  return {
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
    loadSettings,
  };
}
