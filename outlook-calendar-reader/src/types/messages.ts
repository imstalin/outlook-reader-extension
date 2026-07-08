import type {
  AiRequest,
  AiResponse,
  AppSettings,
  ExtractionResult,
} from "./calendar";
import type { SettingsUpdate } from "./settings";

export const MSG = {
  PING: "ocr:ping",
  SCAN_CALENDAR: "ocr:scan_calendar",
  SCAN_VISIBLE: "ocr:scan_visible",
  CALENDAR_CAPTURED: "ocr:calendar_captured",
  CALENDAR_CLEARED: "ocr:calendar_cleared",
  GET_LAST_EXTRACTION: "ocr:get_last_extraction",
  GET_SETTINGS: "ocr:get_settings",
  SET_SETTINGS: "ocr:set_settings",
  AI_ACTION: "ocr:ai_action",
  GET_ACTIVE_TAB_INFO: "ocr:get_active_tab_info",
  OPEN_MEETING_URL: "ocr:open_meeting_url",
} as const;

export type MessageType = (typeof MSG)[keyof typeof MSG];

export interface ScanCalendarRequest {
  type: typeof MSG.SCAN_CALENDAR;
  manual?: boolean;
}

export interface ScanVisibleRequest {
  type: typeof MSG.SCAN_VISIBLE;
}

export interface CalendarCapturedMessage {
  type: typeof MSG.CALENDAR_CAPTURED;
  payload: ExtractionResult;
}

export interface GetSettingsRequest {
  type: typeof MSG.GET_SETTINGS;
}

export interface SetSettingsRequest {
  type: typeof MSG.SET_SETTINGS;
  payload: SettingsUpdate;
}

export interface AiActionRequest {
  type: typeof MSG.AI_ACTION;
  payload: AiRequest;
}

export interface ActiveTabInfo {
  url: string;
  title: string;
  isCalendarPage: boolean;
  source: "outlook" | "teams" | "unknown";
}

export interface BackgroundResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
}

export type SidePanelMessage =
  | ScanCalendarRequest
  | ScanVisibleRequest
  | GetSettingsRequest
  | SetSettingsRequest
  | AiActionRequest
  | { type: typeof MSG.GET_LAST_EXTRACTION }
  | { type: typeof MSG.GET_ACTIVE_TAB_INFO }
  | { type: typeof MSG.OPEN_MEETING_URL; payload: { url: string } }
  | { type: typeof MSG.PING };

export type { AiResponse, AppSettings, ExtractionResult };
