import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { createStore, useStore } from "../../lib/store";
import { currentPosition, type MusicState } from "./store";
import { indexAt, timelineFrom, type LyricLine, type LyricsRecord, type Timeline } from "../../../packages/idle/src/lyrics";

// The parsing and pacing are shared with Duri Mobile (packages/idle).
export { buildTimeline, indexAt, parseLrc, plainTimeline, timelineFrom, wordKey, wordLinesToRaw } from "../../../packages/idle/src/lyrics";
export type { LyricLine, LyricWord, LyricsRecord, Timeline, WordLineRecord } from "../../../packages/idle/src/lyrics";


export type LyricsStatus =
  | { kind: "loading" }
  | { kind: "ready"; timeline: Timeline }
  | { kind: "instrumental" }
  | { kind: "none" }
  | { kind: "error" }
  | { kind: "idle" };

/**
 * Lyrics per track, shared by everything in the window that shows them (the
 * pill, the expanded view, Idle Mode), so a song is asked for only once.
 * Keyed by track and length, since the length is part of the lookup and
 * Windows often reports a new song's title while the length is still the
 * previous song's: the first answer can be a miss that the right length fixes.
 */
const lyricsStore = createStore<ReadonlyMap<string, LyricsStatus>>(new Map());
const requested = new Set<string>();
const KEEP = 24;

function request(key: string, query: { artist: string; title: string; album: string; durationMs: number }) {
  if (requested.has(key)) return;
  requested.add(key);
  const settle = (status: LyricsStatus) =>
    lyricsStore.set((prev) => {
      const next = new Map(prev);
      next.set(key, status);
      // Forget the oldest songs; they are in the backend's cache anyway.
      for (const old of next.keys()) {
        if (next.size <= KEEP) break;
        next.delete(old);
        requested.delete(old);
      }
      return next;
    });
  invoke<LyricsRecord>("lyrics_get", query)
    .then((rec) => {
      const timeline = rec.found ? timelineFrom(rec, query.durationMs) : null;
      settle(timeline ? { kind: "ready", timeline } : rec.instrumental ? { kind: "instrumental" } : { kind: "none" });
    })
    .catch(() => {
      // A network error may pass: let the next view of this song ask again.
      requested.delete(key);
      settle({ kind: "error" });
    });
}

/**
 * Lyrics for the current song, and nothing at all while `enabled` is false.
 * A short delay rides out the title flickering while a player switches.
 */
export function useLyrics(state: MusicState, enabled: boolean): LyricsStatus {
  const { trackKey, title, artist, album, durationMs, available } = state;
  // Whole seconds, so sub-second corrections of the length don't ask again.
  const duration = Math.max(0, Math.round(durationMs / 1000));
  const wanted = enabled && available && title ? `${trackKey}|${duration}` : "";
  const statuses = useStore(lyricsStore);

  useEffect(() => {
    if (!wanted) return;
    const id = setTimeout(() => request(wanted, { artist, title, album, durationMs: duration * 1000 }), 350);
    return () => clearTimeout(id);
    // The key covers the track and its length.
  }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!wanted) return { kind: "idle" };
  return statuses.get(wanted) ?? shownWhileLoading(statuses, trackKey);
}

/**
 * While the same song is asked for again with a corrected length, keep
 * showing lyrics it already has instead of blinking to loading.
 */
function shownWhileLoading(statuses: ReadonlyMap<string, LyricsStatus>, trackKey: string): LyricsStatus {
  let shown: LyricsStatus = { kind: "loading" };
  for (const [key, status] of statuses) {
    if (key.startsWith(`${trackKey}|`) && (status.kind === "ready" || status.kind === "instrumental")) shown = status;
  }
  return shown;
}

/**
 * Index of the line being sung, re-rendering only when it changes (a timer
 * set for the next line's start, not every frame).
 */
export function useLineIndex(lines: LyricLine[], state: MusicState, synced: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!synced) return;
    const t = Date.now();
    const pos = currentPosition(state, t);
    const live = indexAt(lines, pos);
    let delay: number | null = null;
    if (live !== indexAt(lines, currentPosition(state, now))) delay = 0;
    else if (state.playing && lines[live + 1]) delay = lines[live + 1].t - pos + 10;
    if (delay === null) return;
    const id = setTimeout(() => setNow(Date.now()), Math.max(0, delay));
    return () => clearTimeout(id);
  }, [lines, state, now, synced]);
  return synced ? indexAt(lines, currentPosition(state, now)) : -1;
}
