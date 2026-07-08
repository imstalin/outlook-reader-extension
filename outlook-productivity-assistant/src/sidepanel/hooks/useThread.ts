import { useEffect, useState } from "react";
import type { EmailThread } from "../../types/thread";
import { bg, onThreadEvent } from "../bridge";

export function useThread() {
  const [thread, setThread] = useState<EmailThread | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    setLoading(true);
    try {
      const captured = await bg<EmailThread | null>("captureThread");
      setThread(captured);
    } catch {
      try {
        const last = await bg<EmailThread | null>("getLastThread");
        setThread(last);
      } catch {
        setThread(null);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    bg<EmailThread | null>("getLastThread")
      .then(setThread)
      .catch(() => setThread(null))
      .finally(() => setLoading(false));

    return onThreadEvent((msg) => {
      if (msg.type === "THREAD_CAPTURED") {
        setThread(msg.payload as EmailThread);
      }
      if (msg.type === "THREAD_CLEARED") setThread(null);
    });
  }, []);

  return { thread, loading, refresh };
}
