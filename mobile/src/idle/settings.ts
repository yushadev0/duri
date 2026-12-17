/**
 * How Idle looks, chosen in Settings › Idle. Kept on the device (each phone
 * or tablet on the desk has its own), in AsyncStorage.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { isTime, type NightMode } from "./night";

export type ClockStyle = "digital" | "analog";
export type MusicLook = "auto" | "network" | "reactive" | "lyrics" | "cover";

export const MUSIC_LOOKS: MusicLook[] = ["auto", "network", "reactive", "lyrics", "cover"];

export interface IdleSettings {
  clock: ClockStyle;
  seconds: boolean;
  date: boolean;
  weather: boolean;
  /** The now-playing widget and the Music page. */
  music: boolean;
  musicLook: MusicLook;
  /** Idle in red, for a dark room; "auto" between the two times below. */
  night: NightMode;
  /** Minutes after midnight. */
  nightFrom: number;
  nightTo: number;
  /** Minutes without a touch before Idle starts by itself; 0 is never. */
  autoStart: number;
}

export const AUTO_START_CHOICES = [0, 1, 5, 10] as const;

const DEFAULTS: IdleSettings = {
  clock: "digital",
  seconds: false,
  date: true,
  weather: false,
  music: true,
  musicLook: "auto",
  night: "off",
  nightFrom: 23 * 60,
  nightTo: 7 * 60,
  autoStart: 0,
};

const KEY = "duri.idle";
let current = DEFAULTS;
const listeners = new Set<() => void>();

/** Keeps only known keys with the right types, so an old or damaged value can't break Idle. */
function sanitize(raw: unknown): IdleSettings {
  const v = (raw && typeof raw === "object" ? { ...raw } : {}) as Record<string, unknown>;
  const pick = <K extends keyof IdleSettings>(k: K, ok: (x: unknown) => boolean) => (ok(v[k]) ? (v[k] as IdleSettings[K]) : DEFAULTS[k]);
  // Up to 2.0.0 a switch.
  if (typeof v.night === "boolean") v.night = v.night ? "on" : "off";
  const bool = (x: unknown) => typeof x === "boolean";
  return {
    clock: pick("clock", (x) => x === "digital" || x === "analog"),
    seconds: pick("seconds", bool),
    date: pick("date", bool),
    weather: pick("weather", bool),
    music: pick("music", bool),
    musicLook: pick("musicLook", (x) => (MUSIC_LOOKS as unknown[]).includes(x)),
    night: pick("night", (x) => x === "off" || x === "on" || x === "auto"),
    nightFrom: pick("nightFrom", isTime),
    nightTo: pick("nightTo", isTime),
    autoStart: pick("autoStart", (x) => (AUTO_START_CHOICES as readonly unknown[]).includes(x)),
  };
}

AsyncStorage.getItem(KEY)
  .then((text) => {
    if (!text) return;
    current = sanitize(JSON.parse(text));
    listeners.forEach((l) => l());
  })
  .catch(() => {});

export function updateIdleSettings(patch: Partial<IdleSettings>) {
  current = sanitize({ ...current, ...patch });
  listeners.forEach((l) => l());
  AsyncStorage.setItem(KEY, JSON.stringify(current)).catch(() => {});
}

export function useIdleSettings(): IdleSettings {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
