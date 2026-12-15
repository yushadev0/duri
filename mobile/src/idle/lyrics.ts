/**
 * Lyrics for the song playing on the PC, through the PC (its LRCLIB lookup
 * and cache), as a timeline from packages/idle. One request per song and
 * length (Windows may report the previous song's length at first). Misses are
 * asked again when the song comes back: the PC has its own cache, and may
 * have found the lyrics since.
 */
import { timelineFrom, type LyricsRecord, type Timeline } from "@duri/idle";
import type { MusicState } from "@duri/protocol";
import { useEffect, useState } from "react";
import { useLink } from "@/link/LinkProvider";

export type LyricsStatus = { kind: "idle" } | { kind: "loading" } | { kind: "ready"; timeline: Timeline } | { kind: "instrumental" } | { kind: "none" } | { kind: "error" };

const results = new Map<string, LyricsStatus>();
const KEEP = 16;

export function useLyrics(state: MusicState | undefined, enabled: boolean): LyricsStatus {
  const { call, status } = useLink();
  const connected = status.state === "connected";
  const duration = Math.max(0, Math.round((state?.durationMs ?? 0) / 1000));
  const key = enabled && state?.available && state.title ? `${state.trackKey}|${duration}` : "";
  const [, setVersion] = useState(0);

  useEffect(() => {
    if (!key || !state || !connected) return;
    const known = results.get(key);
    if (known && known.kind !== "error" && known.kind !== "none") return;
    // Rides out the title flickering while a player switches.
    const timer = setTimeout(() => {
      results.set(key, { kind: "loading" });
      setVersion((v) => v + 1);
      call("music.lyrics", { artist: state.artist, title: state.title, album: state.album, durationMs: duration * 1000 })
        .then((rec: LyricsRecord) => {
          const timeline = rec.found ? timelineFrom(rec, duration * 1000) : null;
          results.set(key, timeline ? { kind: "ready", timeline } : rec.instrumental ? { kind: "instrumental" } : { kind: "none" });
        })
        .catch(() => results.set(key, { kind: "error" }))
        .finally(() => {
          for (const old of results.keys()) {
            if (results.size <= KEEP) break;
            results.delete(old);
          }
          setVersion((v) => v + 1);
        });
    }, 350);
    return () => clearTimeout(timer);
  }, [key, connected]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!key) return { kind: "idle" };
  const now = results.get(key);
  return now && now.kind !== "loading" ? now : shownWhileLoading(state?.trackKey ?? "");
}

/** Lyrics the song already has under another length, instead of blinking to loading. */
function shownWhileLoading(trackKey: string): LyricsStatus {
  let shown: LyricsStatus = { kind: "loading" };
  for (const [key, status] of results) {
    if (key.startsWith(`${trackKey}|`) && (status.kind === "ready" || status.kind === "instrumental")) shown = status;
  }
  return shown;
}
