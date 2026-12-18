/** Where the song is, and going elsewhere in it: for Idle's Music page and the Deck. */
import { currentPosition, type MusicState } from "@duri/protocol";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLink } from "@/link/LinkProvider";

/** "3:05" */
export function clockText(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/**
 * Plays the song from a place in it. What follows the song goes there at once, until the PC
 * reports the new position (or 2 seconds pass without one).
 */
export function useSeek(state: MusicState) {
  const { call, clockOffset, status } = useLink();
  const [seek, setSeek] = useState<{ ms: number; at: number; from: number } | null>(null);
  useEffect(() => {
    if (!seek) return;
    if (state.positionUpdatedAt !== seek.from) return setSeek(null);
    const timer = setTimeout(() => setSeek(null), 2000);
    return () => clearTimeout(timer);
  }, [seek, state.positionUpdatedAt]);
  const latest = useRef({ call, clockOffset, from: state.positionUpdatedAt });
  latest.current = { call, clockOffset, from: state.positionUpdatedAt };
  const go = useCallback((ms: number) => {
    const { call, clockOffset, from } = latest.current;
    Haptics.selectionAsync().catch(() => {});
    setSeek({ ms, at: Date.now() + clockOffset, from });
    call("music.seek", { positionMs: Math.round(ms) }).catch(() => setSeek(null));
  }, []);
  return {
    state: seek ? { ...state, positionMs: seek.ms, positionUpdatedAt: seek.at } : state,
    go: state.canSeek && status.state === "connected" ? go : undefined,
  };
}

/** Song position, re-rendering every `ms` while playing. */
export function usePosition(state: MusicState, ms: number) {
  const { clockOffset } = useLink();
  const [, set] = useState(0);
  useEffect(() => {
    if (!state.playing) return;
    const timer = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(timer);
  }, [ms, state.playing]);
  return currentPosition(state, Date.now(), clockOffset);
}
