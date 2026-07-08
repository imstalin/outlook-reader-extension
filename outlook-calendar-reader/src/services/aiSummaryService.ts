import type { AiRequest, AiResponse, CalendarMeeting } from "../types/calendar";
import { getSettings } from "./settingsStorage";
import { safeLog } from "../utils/logger";

function meetingsToContext(meetings: CalendarMeeting[]): string {
  return meetings
    .map(
      (m) =>
        `- ${m.title} | ${m.date} ${m.startTime}-${m.endTime}` +
        (m.organizer ? ` | Organizer: ${m.organizer}` : "") +
        (m.location ? ` | Location: ${m.location}` : "") +
        (m.description ? ` | Agenda: ${m.description.slice(0, 200)}` : " | No agenda")
    )
    .join("\n");
}

function promptForAction(req: AiRequest): string {
  const ctx = meetingsToContext(req.meetings);

  switch (req.action) {
    case "summarize_day":
      return `Summarize this workday schedule in 3-5 bullet points. Highlight key meetings, gaps, and prep needs.\n\n${ctx}`;
    case "summarize_week":
      return `Summarize this week's calendar. Note heavy days, recurring meetings, and focus opportunities.\n\n${ctx}`;
    case "prepare_next_meeting": {
      const next = req.meetings.find((m) => m.id === req.targetMeetingId) || req.meetings[0];
      return `Help me prepare for this meeting. Suggest 3 discussion points and 2 questions.\n\nMeeting: ${next?.title}\n${meetingsToContext([next])}`;
    }
    case "draft_follow_up": {
      const target = req.meetings.find((m) => m.id === req.targetMeetingId) || req.meetings[0];
      return `Draft a brief professional follow-up email outline (not sent) for:\n${target?.title}\n${target?.description || "No description captured."}`;
    }
    case "identify_conflicts":
      return `List scheduling conflicts and overlapping meetings from this data. Be concise.\n\n${ctx}`;
    case "suggest_focus_blocks":
      return `Suggest optimal focus blocks during work hours based on this schedule. Assume 8am-6pm work day.\n\n${ctx}`;
    case "convert_to_gitlab_task": {
      const target = req.meetings.find((m) => m.id === req.targetMeetingId) || req.meetings[0];
      return `Convert this meeting into a GitLab issue draft (title, description, labels, checklist). Do not create it.\n\n${meetingsToContext([target])}`;
    }
    default:
      return ctx;
  }
}

/** Offline fallback when no API key configured. */
function offlineResponse(req: AiRequest): string {
  switch (req.action) {
    case "summarize_day":
      return `Today: ${req.summary?.totalMeetings ?? 0} meetings, ${req.summary?.totalMeetingHours ?? 0}h total. Focus time: ${Math.round((req.summary?.availableFocusMinutes ?? 0) / 60)}h. Configure an AI API key in Settings for richer summaries.`;
    case "identify_conflicts":
      return req.summary?.conflicts.length
        ? req.summary.conflicts.map((c) => `Conflict: ${c.titles.join(" ↔ ")} (${c.overlapMinutes} min overlap)`).join("\n")
        : "No conflicts detected in extracted data.";
    default:
      return "Configure an OpenAI-compatible API key in Settings to use AI actions. Data stays local until you click an action.";
  }
}

export async function runAiAction(req: AiRequest): Promise<AiResponse> {
  const settings = await getSettings();

  if (!settings.ai.enabled || !settings.ai.apiKey.trim()) {
    return {
      action: req.action,
      content: offlineResponse(req),
      generatedAt: new Date().toISOString(),
    };
  }

  const prompt = promptForAction(req);
  safeLog("AI request", { action: req.action, promptLength: prompt.length }, settings.privacy);

  const res = await fetch(`${settings.ai.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${settings.ai.apiKey}`,
    },
    body: JSON.stringify({
      model: settings.ai.model,
      messages: [
        {
          role: "system",
          content:
            "You are a calendar productivity assistant. Use only the meeting data provided. Never invent meetings. Be concise.",
        },
        { role: "user", content: prompt },
      ],
      temperature: 0.4,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`AI request failed (${res.status}): ${errText.slice(0, 200)}`);
  }

  const json = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = json.choices?.[0]?.message?.content?.trim() || "No response from AI.";

  return {
    action: req.action,
    content,
    generatedAt: new Date().toISOString(),
  };
}