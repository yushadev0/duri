import { useEffect, useRef, useState } from "react";
import { useSong } from "../lib/song";
import type { App } from "./views";

export type Alert = "ask" | "allowed" | "denied" | "timer" | "choose" | "done" | "copied";
/** Notices that go away by themselves, and after how long. */
const PASSING: Partial<Record<Alert, number>> = { allowed: 2200, denied: 2200, done: 3200, copied: 1500 };

/** What the working island in the hero is doing. The rules are the app's: hover opens it, a click opens it wider, what needs you comes first. */
export function useDemo(running: boolean) {
  const song = useSong(running);
  const [mode, setMode] = useState<"idle" | "compact" | "expanded">("idle");
  const [app, setApp] = useState<App>("music");
  const [alert, setAlert] = useState<Alert | null>(null);
  const [drag, setDrag] = useState<"away" | "over" | null>(null);
  const [job, setJob] = useState<{ format: string; part: number } | null>(null);
  const [left, setLeft] = useState<{ total: number; now: number } | null>(null);
  const hover = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    const after = alert && PASSING[alert];
    if (!after) return;
    const id = setTimeout(() => setAlert(null), after);
    return () => clearTimeout(id);
  }, [alert]);

  const counting = !!left;
  useEffect(() => {
    if (!counting) return;
    const id = setInterval(() => setLeft((l) => l && { ...l, now: l.now - 1 }), 1000);
    return () => clearInterval(id);
  }, [counting]);
  if (left && left.now <= 0) {
    setLeft(null);
    setAlert("timer");
  }

  const converting = !!job && job.part < 1;
  useEffect(() => {
    if (!converting) return;
    const id = setInterval(() => setJob((j) => j && { ...j, part: Math.min(1, j.part + 0.04) }), 90);
    return () => clearInterval(id);
  }, [converting]);
  if (job && job.part >= 1 && alert !== "done" && alert === null) {
    setAlert("done");
    setJob(null);
  }

  const point = (inside: boolean) => {
    clearTimeout(hover.current);
    hover.current = setTimeout(() => setMode((m) => (inside ? (m === "idle" ? "compact" : m) : "idle")), inside ? 90 : mode === "expanded" ? 520 : 260);
  };
  const close = () => {
    clearTimeout(hover.current);
    setMode("idle");
    setAlert((a) => (a === "timer" || a === "choose" || a === "ask" ? null : a));
  };
  useEffect(() => () => clearTimeout(hover.current), []);

  return {
    song,
    mode,
    app,
    alert,
    drag,
    job,
    left,
    point,
    close,
    setDrag,
    open: (next: App = app) => {
      clearTimeout(hover.current);
      setApp(next);
      setMode("expanded");
    },
    show: (next: Alert | null) => {
      setMode("idle");
      setAlert(next);
    },
    drop: () => {
      setDrag(null);
      setMode("idle");
      setJob(null);
      setAlert("choose");
    },
    convert: (format: string) => {
      setAlert(null);
      setJob({ format, part: 0 });
    },
    count: (seconds: number | null) => setLeft(seconds === null ? null : { total: seconds, now: seconds }),
    dismiss: () => setAlert(null),
  };
}
export type Demo = ReturnType<typeof useDemo>;
