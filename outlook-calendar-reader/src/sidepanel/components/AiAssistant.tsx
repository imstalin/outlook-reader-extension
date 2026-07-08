import type { AiAction, AiResponse } from "../../types/calendar";

const AI_ACTIONS: { id: AiAction; label: string }[] = [
  { id: "summarize_day", label: "Summarize my day" },
  { id: "summarize_week", label: "Summarize my week" },
  { id: "prepare_next_meeting", label: "Prepare for next meeting" },
  { id: "draft_follow_up", label: "Draft follow-up" },
  { id: "identify_conflicts", label: "Identify conflicts" },
  { id: "suggest_focus_blocks", label: "Suggest focus blocks" },
  { id: "convert_to_gitlab_task", label: "Convert to GitLab task" },
];

interface Props {
  loading: boolean;
  result: AiResponse | null;
  onAction: (action: AiAction) => void;
}

export function AiAssistant({ loading, result, onAction }: Props) {
  return (
    <section className="panel-section ai-panel">
      <h2 className="panel-section__title">AI Assistant</h2>
      <p className="ai-panel__note">
        AI uses only extracted meeting data. Nothing is sent until you click an action.
      </p>
      <div className="ai-actions">
        {AI_ACTIONS.map((a) => (
          <button
            key={a.id}
            type="button"
            className="btn btn--secondary btn--sm"
            disabled={loading}
            onClick={() => onAction(a.id)}
          >
            {a.label}
          </button>
        ))}
      </div>
      {loading && <p className="ai-panel__loading">Generating…</p>}
      {result && (
        <div className="ai-result">
          <h3>{result.action.replace(/_/g, " ")}</h3>
          <pre>{result.content}</pre>
        </div>
      )}
    </section>
  );
}
