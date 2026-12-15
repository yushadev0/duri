/**
 * A level on the PC behind a slider here (the master volume, an app's).
 * While the finger is down the bar leads, as the PC's echoes would make it
 * jump, and the PC gets a few values a second.
 */
import { useEffect, useRef, useState } from "react";

/** At most one value sent per this many ms while dragging. */
const SEND_EVERY = 60;
/** The bar keeps its own value this long after, so the last echo lands first. */
const HOLD = 400;

export function useLevel(remote: number, send: (level: number) => void) {
  const [local, setLocal] = useState<number | null>(null);
  const last = useRef(0);
  const queued = useRef<ReturnType<typeof setTimeout> | null>(null);
  const release = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (queued.current) clearTimeout(queued.current);
      if (release.current) clearTimeout(release.current);
    },
    [],
  );

  const queue = (v: number, now = false) => {
    if (queued.current) clearTimeout(queued.current);
    const wait = now ? 0 : Math.max(0, SEND_EVERY - (Date.now() - last.current));
    queued.current = setTimeout(() => {
      last.current = Date.now();
      send(v);
    }, wait);
  };

  const level = local ?? remote;
  return {
    level,
    percent: Math.round(level * 100),
    onChange: (v: number) => {
      if (release.current) clearTimeout(release.current);
      setLocal(v);
      queue(v);
    },
    onCommit: (v: number) => {
      queue(v, true);
      setLocal(v);
      if (release.current) clearTimeout(release.current);
      release.current = setTimeout(() => setLocal(null), HOLD);
    },
  };
}
