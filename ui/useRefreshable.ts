import { useCallback, useEffect, useRef, useState } from "react";

type Load<T> = () => Promise<T>;

interface Snapshot<T> {
  load: Load<T>;
  data: T | null;
  loading: boolean;
  error: string | null;
}

// The memoized loader identifies the exact resource (including host and range).
// A new resource may start immediately. Ticks for the same one share its read.
export function useRefreshable<T>(load: Load<T> | null) {
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null);
  const pending = useRef<{ load: Load<T> } | null>(null);

  const refresh = useCallback(async () => {
    if (!load || pending.current?.load === load) return;
    const request = { load };
    pending.current = request;
    setSnapshot((prev) => ({
      load,
      data: prev?.load === load ? prev.data : null,
      loading: true,
      error: null,
    }));
    try {
      const data = await load();
      if (pending.current === request) {
        setSnapshot({ load, data, loading: false, error: null });
      }
    } catch (cause) {
      if (pending.current !== request) return;
      const error = cause instanceof Error ? cause.message : String(cause);
      setSnapshot((prev) =>
        prev?.load === load ? { ...prev, error, loading: false } : prev,
      );
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }, [load]);

  useEffect(() => {
    if (load) void refresh();
    else setSnapshot(null);
    return () => {
      pending.current = null;
    };
  }, [load, refresh]);

  const current = snapshot?.load === load ? snapshot : null;
  return {
    data: current?.data ?? null,
    loading: current?.loading ?? load !== null,
    error: current?.error ?? null,
    refresh,
  };
}
