import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "../lib/api";

/** Serializes writes, flushes on navigation, and never replaces newer edits with an old response. */
export function useAutosave<T>({
  path,
  method = "PATCH",
  value,
  onSaved,
}: {
  path: string;
  method?: string;
  value: T;
  onSaved?: () => void;
}) {
  const serialized = JSON.stringify(value);
  const latest = useRef(serialized);
  latest.current = serialized;
  const committed = useRef(serialized);
  const running = useRef<Promise<void> | null>(null);
  const callback = useRef(onSaved);
  callback.current = onSaved;
  const [state, setState] = useState("Saved");
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const flush = useCallback(async () => {
    if (running.current) {
      await running.current;
      if (latest.current === committed.current) return;
    }
    if (latest.current === committed.current) return;
    const write = async () => {
      try {
        while (latest.current !== committed.current) {
          const snapshot = latest.current;
          setState("Saving…");
          await api(path, method, JSON.parse(snapshot) as T);
          committed.current = snapshot;
          setSavedAt(new Date().toISOString());
        }
        setState("Saved");
        callback.current?.();
      } catch (e) {
        setState("Save failed — use Save now to retry");
        toast.error((e as Error).message);
      }
    };
    running.current = write().finally(() => {
      running.current = null;
    });
    await running.current;
  }, [path, method]);
  useEffect(() => {
    if (serialized !== committed.current) setState("Unsaved changes");
    const timer = setTimeout(() => void flush(), 650);
    return () => clearTimeout(timer);
  }, [serialized, flush]);
  useEffect(() => {
    function before(e: BeforeUnloadEvent) {
      if (latest.current !== committed.current) {
        e.preventDefault();
        e.returnValue = "";
      }
    }
    window.addEventListener("beforeunload", before);
    return () => {
      window.removeEventListener("beforeunload", before);
      void flush();
    };
  }, [flush]);
  return { status: state, savedAt, flush };
}
