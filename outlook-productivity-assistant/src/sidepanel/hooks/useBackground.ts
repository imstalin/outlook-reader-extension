import { useCallback, useState } from "react";
import { bg } from "../bridge";

export function useBackground() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = useCallback(
    async <T,>(type: string, payload?: Record<string, unknown>): Promise<T> => {
      setLoading(true);
      setError(null);
      try {
        return await bg<T>(type, payload);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setError(msg);
        throw e;
      } finally {
        setLoading(false);
      }
    },
    []
  );

  return { send, loading, error, setError };
}
