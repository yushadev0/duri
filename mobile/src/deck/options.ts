/**
 * What can be set on the back of a widget (FlipCard.tsx), as plain functions:
 * reading it from storage, and the time in another city.
 */
export interface City {
  name: string;
  latitude: number;
  longitude: number;
  /** IANA time zone, "Asia/Tokyo". */
  zone: string;
}

export interface Options {
  /** Clock: without it, the tile's size decides. */
  look?: "digital" | "analog";
  /** Clock: without it, only the largest size shows them. */
  seconds?: boolean;
  /** Weather at 2×2: without it, three days under the next hours. */
  days?: 3 | 7;
  /** Clock and weather: without it, here. */
  city?: City;
  /** Lyrics: false keeps them apart from a Music widget under them. */
  join?: false;
  /** Lyrics: on the theme's own tile. Without it, over the song's cover, blurred. */
  background?: "theme";
  /** Lyrics: false leaves the cover out of the Music widget joined to it. */
  cover?: false;
  /** Disk: the drive shown first, "D:". Without it, Windows' own. */
  drive?: string;
  /** App volumes: the app shown first. Without it, the one heard last. The name is for while it's closed. */
  app?: { id: string; name: string };
  /** Coding agents at 2×2: this agent's latest session in full. Without it, every session. */
  agent?: "claude" | "codex" | "gemini";
  /** System: the CPU's and GPU's temperatures under their rings. */
  temps?: true;
  /** Temperature at 2×2: false leaves the cores out. */
  cores?: false;
  /** FPS: the program to follow, "game.exe". Without it, the one in front. */
  game?: string;
  /** Timer: the length last started from the tile, in ms, where its wheels begin. Without it, 5 minutes. */
  lastMs?: number;
}

/** The widgets with something on their back. The volume's output and the music's player are the PC's, not options of the tile, and Send File does its work there. */
const SETTINGS_KINDS = ["clock", "weather", "music", "lyrics", "disk", "system", "temp", "fps", "volume", "mixer", "files", "agents"] as const;
export type SettingsKind = (typeof SETTINGS_KINDS)[number];
export const hasSettings = (kind: string): kind is SettingsKind => (SETTINGS_KINDS as readonly string[]).includes(kind);

const record = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;

function readCity(raw: unknown): City | null {
  const { name, latitude, longitude, zone } = record(raw);
  if (typeof name !== "string" || !name || typeof zone !== "string" || !zone) return null;
  if (typeof latitude !== "number" || typeof longitude !== "number" || !(Math.abs(latitude) <= 90) || !(Math.abs(longitude) <= 180)) return null;
  return { name, latitude, longitude, zone };
}

/** Stored options, keeping only what this kind of widget has; undefined when that is nothing. */
export function readOptions(kind: string, raw: unknown): Options | undefined {
  const r = record(raw);
  const out: Options = {};
  if (kind === "clock" && (r.look === "digital" || r.look === "analog")) out.look = r.look;
  if (kind === "clock" && typeof r.seconds === "boolean") out.seconds = r.seconds;
  if (kind === "weather" && (r.days === 3 || r.days === 7)) out.days = r.days;
  if (kind === "lyrics" && r.join === false) out.join = false;
  if (kind === "lyrics" && r.background === "theme") out.background = "theme";
  if (kind === "lyrics" && r.cover === false) out.cover = false;
  const city = kind === "clock" || kind === "weather" ? readCity(r.city) : null;
  if (city) out.city = city;
  if (kind === "disk" && typeof r.drive === "string" && r.drive) out.drive = r.drive;
  const app = record(r.app);
  if (kind === "mixer" && typeof app.id === "string" && app.id && typeof app.name === "string") out.app = { id: app.id, name: app.name };
  if (kind === "agents" && (r.agent === "claude" || r.agent === "codex" || r.agent === "gemini")) out.agent = r.agent;
  if (kind === "system" && r.temps === true) out.temps = true;
  if (kind === "temp" && r.cores === false) out.cores = false;
  if (kind === "fps" && typeof r.game === "string" && r.game) out.game = r.game;
  if (kind === "timer" && typeof r.lastMs === "number" && Number.isInteger(r.lastMs) && r.lastMs >= 1000 && r.lastMs <= 86_400_000) out.lastMs = r.lastMs;
  return Object.keys(out).length ? out : undefined;
}

export interface FoundCity extends City {
  /** Province or state, then country: tells apart cities with one name. */
  region: string;
}

/** Open-Meteo's geocoding answer. Places without a time zone are left out. */
export function readCities(json: unknown): FoundCity[] {
  const { results } = record(json);
  return (Array.isArray(results) ? results : []).flatMap((v: unknown) => {
    const r = record(v);
    const city = readCity({ ...r, zone: r.timezone });
    if (!city) return [];
    const region = [r.admin1, r.country].filter((p) => typeof p === "string" && p && p !== city.name).join(", ");
    return [{ ...city, region }];
  });
}

const clocks = new Map<string, Intl.DateTimeFormat | null>();

/**
 * A Date whose local hours, minutes and day are what clocks show in `zone`,
 * so whatever draws the local time can draw it. Null for a zone this device
 * doesn't know. (In the hour the device itself skips in spring, it is off by
 * one.)
 */
export function timeIn(now: Date, zone: string): Date | null {
  let clock = clocks.get(zone);
  if (clock === undefined) {
    try {
      clock = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hour12: true });
    } catch {
      clock = null;
    }
    clocks.set(zone, clock);
  }
  if (!clock) return null;
  // "12/15/2026, 3:05:09 PM"
  const text = clock.format(now);
  const [month, day, year, hour, minute, second] = (text.match(/\d+/g) ?? []).map(Number);
  if (second === undefined) return null;
  return new Date(year, month - 1, day, (hour % 12) + (/p/i.test(text) ? 12 : 0), minute, second);
}

/** How a city's time differs from here: days (-1, 0, 1) and "+6", "−3:30" (empty when the same). */
export function difference(now: Date, there: Date): { days: number; hours: string } {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  const wall = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes());
  const minutes = (wall(there) - wall(now)) / 60_000;
  const away = Math.abs(minutes);
  const rest = away % 60;
  const hours = minutes ? `${minutes > 0 ? "+" : "−"}${Math.floor(away / 60)}${rest ? `:${String(rest).padStart(2, "0")}` : ""}` : "";
  return { days: day(there) - day(now), hours };
}

/** The drives in the order a tile shows them: the chosen one first, even when it is gone (null), else Windows' own. */
export function orderDrives<D extends { name: string }>(drives: D[], chosen?: string): { name: string; drive: D | null }[] {
  const first = chosen ?? "C:";
  const rest = drives.filter((d) => d.name !== first).map((drive) => ({ name: drive.name, drive }));
  const found = drives.find((d) => d.name === first);
  return found || chosen ? [{ name: first, drive: found ?? null }, ...rest] : rest;
}

/** The apps in the order a tile shows them: the chosen one first, even when it is closed (null). */
export function orderApps<A extends { id: string; name: string }>(apps: A[], chosen?: { id: string; name: string }): { id: string; name: string; app: A | null }[] {
  const all = apps.map((app) => ({ id: app.id, name: app.name, app }));
  if (!chosen) return all;
  const found = all.find((a) => a.id === chosen.id);
  return [found ?? { ...chosen, app: null }, ...all.filter((a) => a !== found)];
}
