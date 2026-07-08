import { useState } from "react";
import type { ReplyTone } from "../../types/analysis";
import { REPLY_TONES } from "../../utils/constants";

interface Props {
  onGenerate: (tone: ReplyTone) => Promise<string>;
  onInsert: (text: string) => Promise<void>;
  defaultTone?: ReplyTone;
  loading: boolean;
}

export function ReplyPanel({ onGenerate, onInsert, defaultTone = "concise", loading }: Props) {
  const [tone, setTone] = useState<ReplyTone>(defaultTone);
  const [draft, setDraft] = useState("");
  const [status, setStatus] = useState<string | null>(null);

  async function generate() {
    setStatus(null);
    const text = await onGenerate(tone);
    setDraft(text);
  }

  async function insert() {
    setStatus(null);
    await onInsert(draft);
    setStatus("Inserted into Outlook — review and send manually.");
  }

  return (
    <div className="stack">
      <div className="row">
        <select
          value={tone}
          onChange={(e) => setTone(e.target.value as ReplyTone)}
          aria-label="Reply tone"
        >
          {REPLY_TONES.map((t) => (
            <option key={t} value={t}>
              {t.replace(/_/g, " ")}
            </option>
          ))}
        </select>
        <button className="btn btn-primary" onClick={generate} disabled={loading}>
          Generate draft
        </button>
      </div>
      <textarea
        rows={14}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Generate a reply or write your own…"
      />
      <button
        className="btn btn-accent"
        onClick={insert}
        disabled={!draft.trim() || loading}
      >
        Insert into Outlook
      </button>
      <p className="hint">Draft only — never sent automatically.</p>
      {status && <p className="banner banner-ok">{status}</p>}
    </div>
  );
}
