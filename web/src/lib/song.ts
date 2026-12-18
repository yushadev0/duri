import { useEffect, useState } from "react";
import lowTide from "../assets/low-tide.webp";
import nightRoad from "../assets/night-road.webp";

/** The demo's songs: made up, with covers of our own (tools/art.py). Nothing is heard. */
export const SONGS = [
  { cover: nightRoad, accent: "#ff9a5c", length: 214 },
  { cover: lowTide, accent: "#6fd0dc", length: 187 },
];

export function useSong(running: boolean) {
  const [song, set] = useState({ at: 0, pos: 61, playing: true, volume: 0.64 });
  useEffect(() => {
    if (!song.playing || !running) return;
    const id = setInterval(() => set((s) => (s.pos + 1 >= SONGS[s.at].length ? { ...s, at: 1 - s.at, pos: 0 } : { ...s, pos: s.pos + 1 })), 1000);
    return () => clearInterval(id);
  }, [song.playing, running]);
  return {
    ...song,
    ...SONGS[song.at],
    toggle: () => set((s) => ({ ...s, playing: !s.playing })),
    skip: () => set((s) => ({ ...s, at: 1 - s.at, pos: 0, playing: true })),
    back: () => set((s) => (s.pos > 3 ? { ...s, pos: 0 } : { ...s, at: 1 - s.at, pos: 0, playing: true })),
    seek: (part: number) => set((s) => ({ ...s, pos: Math.round(part * SONGS[s.at].length) })),
    setVolume: (volume: number) => set((s) => ({ ...s, volume })),
  };
}
export type Song = ReturnType<typeof useSong>;
