/** Calendar meeting extracted from Outlook Web or Teams DOM. */
export type CalendarSource = "outlook" | "teams" | "unknown";
export type CalendarViewMode = "day" | "week" | "month" | "unknown";
export type ExtractionConfidence = "high" | "medium" | "low";
export type MeetingTimeStatus = "current" | "next" | "past" | "upcoming" | "unknown";

export interface CalendarMeeting {
  id: string;
  title: string;
  /** ISO date YYYY-MM-DD */
  date: string;
  /** ISO 8601 datetime or HH:mm */
  startTime: string;
  endTime: string;
  /** Minutes from midnight for sorting/comparison */
  startMinutes: number;
  endMinutes: number;
  organizer?: string;
  attendees?: string[];
  location?: string;
  teamsLink?: string;
  description?: string;
  /** Raw status text from DOM if visible */
  statusText?: string;
  source: CalendarSource;
  confidence: ExtractionConfidence;
  /** Link to open meeting in Outlook/Teams if available */
  url?: string;
  /** Selector strategy used — useful for debugging */
  extractionMethod?: string;
}

export interface ExtractionResult {
  meetings: CalendarMeeting[];
  source: CalendarSource;
  view: CalendarViewMode;
  extractedAt: string;
  pageUrl: string;
  warnings: string[];
  manualScan: boolean;
  /** 0–100 aggregate confidence */
  overallConfidence: number;
}

export interface FocusBlock {
  date: string;
  startMinutes: number;
  endMinutes: number;
  durationMinutes: number;
  label: string;
}

export interface DaySchedule {
  date: string;
  dayLabel: string;
  meetings: EnrichedMeeting[];
  totalMeetings: number;
  totalMeetingMinutes: number;
  focusBlocks: FocusBlock[];
  isHeavyDay: boolean;
  recurringCandidates: string[];
}

export interface EnrichedMeeting extends CalendarMeeting {
  timeStatus: MeetingTimeStatus;
  hasConflict: boolean;
  conflictWith: string[];
  needsPreparation: boolean;
  missingAgenda: boolean;
}

export interface ProductivitySummary {
  date: string;
  totalMeetings: number;
  totalMeetingHours: number;
  availableFocusMinutes: number;
  firstMeeting?: EnrichedMeeting;
  lastMeeting?: EnrichedMeeting;
  meetingsNeedingPrep: EnrichedMeeting[];
  conflicts: ConflictGroup[];
  suggestedReminders: string[];
}

export interface ConflictGroup {
  meetingIds: string[];
  titles: string[];
  overlapMinutes: number;
}

export interface WeekSummary {
  weekStart: string;
  weekEnd: string;
  days: DaySchedule[];
  totalMeetings: number;
  totalMeetingHours: number;
  heaviestDay?: string;
  totalFocusMinutes: number;
  recurringCandidates: string[];
}

export interface AppSettings {
  ai: {
    apiKey: string;
    model: string;
    baseUrl: string;
    enabled: boolean;
  };
  privacy: {
    enableCache: boolean;
    cacheTtlMinutes: number;
    maskDescriptionsInLogs: boolean;
  };
  schedule: {
    workDayStartMinutes: number;
    workDayEndMinutes: number;
    minFocusBlockMinutes: number;
  };
  preferences: {
    defaultView: "daily" | "weekly";
    useMockData: boolean;
  };
  gitlab?: {
    baseUrl: string;
    token: string;
    defaultProjectId: string;
  };
}

export type AiAction =
  | "summarize_day"
  | "summarize_week"
  | "prepare_next_meeting"
  | "draft_follow_up"
  | "identify_conflicts"
  | "suggest_focus_blocks"
  | "convert_to_gitlab_task";

export interface AiRequest {
  action: AiAction;
  meetings: CalendarMeeting[];
  summary?: ProductivitySummary;
  weekSummary?: WeekSummary;
  targetMeetingId?: string;
}

export interface AiResponse {
  action: AiAction;
  content: string;
  generatedAt: string;
}
