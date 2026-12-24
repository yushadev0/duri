/**
 * Events the phone can subscribe to and the calls it can make: the payloads
 * are the island's own (src-tauri/src/apps), forwarded by
 * src-tauri/src/remote/bridge.rs, which also holds the allowlist.
 */
import type { LyricsRecord } from "@duri/idle";
import type { DeckButton } from "./deck";

/** Mirrors `MusicState` in src-tauri/src/apps/music.rs. */
export interface MusicState {
  available: boolean;
  sourceAppId: string;
  title: string;
  artist: string;
  album: string;
  playing: boolean;
  positionMs: number;
  durationMs: number;
  /** Unix ms, by the PC's clock, at which `positionMs` was measured. */
  positionUpdatedAt: number;
  canToggle: boolean;
  canNext: boolean;
  canPrev: boolean;
  canSeek: boolean;
  /** Keys of every player Windows knows; see `sourceName`. */
  sources: string[];
  /** The player pinned on the PC or here, also while it is closed; null follows Windows. Missing before Duri 2.2. */
  pinned?: string | null;
  trackKey: string;
}

export interface Artwork {
  trackKey: string;
  dataUrl: string | null;
  /** #rrggbb, readable on black (the island's accent rule); added by the bridge. */
  accent: string;
}

export interface VolumeState {
  available: boolean;
  /** 0–1 */
  level: number;
  muted: boolean;
}

/** One app in the PC's volume mixer. Mirrors src-tauri/src/apps/mixer.rs. */
export interface MixerApp {
  /** Stays the same for an app; "system" is Windows' own sounds, which come without a name. */
  id: string;
  name: string;
  /** 0–1, of the master volume. */
  level: number;
  muted: boolean;
  /** Has a stream open now. */
  playing: boolean;
}

export interface AudioOutput {
  id: string;
  /** "Speakers (Realtek(R) Audio)" */
  name: string;
  current: boolean;
}

/** A coding agent's permission prompt. Mirrors `Prompt` and `Ask` in src-tauri/src/apps. */
export interface AgentPrompt {
  id: string;
  /** Missing before Duri 2.2.2, when all were Claude's. */
  agent?: "claude" | "codex" | "gemini";
  /** False: it can only be answered in the PC's terminal. Missing before Duri 2.2.2, when all could be. */
  answerable?: boolean;
  /** The project folder's name. */
  project: string;
  /** Unix ms, by the PC's clock. */
  askedAt: number;
  /** "Bash", "Edit", "mcp__server__tool"… */
  tool: string;
  /** The agent's own words on what it is for. */
  reason: string | null;
  file: string | null;
  /** The command, the file's new text, the link or the plan. */
  body: string;
  /** `body` is a diff: every line starts with "-", "+" or a space. */
  diff: boolean;
  /** Everything else the tool was given, "name: value" by line. */
  rest: string | null;
  /** Too long: some of it isn't here. */
  cut: boolean;
}

/** Mirrors `Stats` in src-tauri/src/remote/stats.rs. Sizes in bytes, speeds in bytes per second. */
export interface SystemStats {
  /** 0–100 */
  cpu: number;
  ram: number;
  /** null when Windows reports no GPU. */
  gpu: number | null;
  ramUsed: number;
  ramTotal: number;
  down: number;
  up: number;
  /** All drives together. */
  diskRead: number;
  diskWrite: number;
  /** Built-in disks, "C:" and on. */
  drives: { name: string; free: number; total: number; read: number; write: number }[];
}

/** A file between this phone and the PC that isn't finished. */
export interface FileEntry {
  id: string;
  name: string;
  size: number;
  /** From the phone to the PC; else the other way. */
  toPc: boolean;
}

/** For one connection of the phone's native code (src-tauri/src/remote/files.rs). */
export interface FileTicket {
  ticket: string;
  up: string;
  down: string;
  /** Where the file goes on from. */
  offset: number;
  size: number;
}

export interface Topics {
  "music.state": MusicState;
  "music.artwork": Artwork;
  volume: VolumeState;
  /** The buttons made in Duri's Settings on the PC. */
  "deck.buttons": DeckButton[];
  /** Changes when `files.list` has something new. Since Duri 2.2. */
  files: number;
  /** The PC's output peak, 0–1, about 30 a second; only while subscribed (the meter runs for it). */
  "audio.level": number;
  /** Once a second; only while subscribed (the PC measures for it). */
  "system.stats": SystemStats;
  /** Apps with sound, those heard lately first; only while subscribed. */
  "audio.apps": MixerApp[];
  "audio.outputs": AudioOutput[];
  /** Waiting for an answer, the oldest first. Subscribed by whoever would show them. */
  "agent.prompts": AgentPrompt[];
  /** Claude's alone: all there is before Duri 2.2.2. */
  "claude.prompts": AgentPrompt[];
}

export type Topic = keyof Topics;

/** Always subscribed. */
export const TOPICS: Topic[] = ["music.state", "music.artwork", "volume", "deck.buttons", "files"];

/** Subscribed only while something on screen needs them. */
export const ON_DEMAND: Topic[] = ["audio.level", "system.stats", "audio.apps", "audio.outputs", "agent.prompts", "claude.prompts"];

export interface Methods {
  "pc.info": { args: undefined; result: { name: string; app: string; protocol: number; now: number } };
  /** Since Duri 2.1; before it, "unknownMethod". Answers, then does it. Fails with "unsupported" on a PC that can't sleep. */
  "pc.power": { args: { action: "sleep" | "shutDown" }; result: null };
  "music.control": { args: { command: "toggle" | "next" | "prev" }; result: null };
  "music.seek": { args: { positionMs: number }; result: null };
  /** null follows whatever Windows considers the current player. */
  "music.select": { args: { sourceAppId: string | null }; result: null };
  /** Through the PC's LRCLIB lookup and cache (src-tauri/src/apps/lyrics.rs). */
  "music.lyrics": { args: { artist: string; title: string; album: string; durationMs: number }; result: LyricsRecord };
  "volume.set": { args: { level: number }; result: null };
  "volume.toggleMute": { args: undefined; result: null };
  /** These three need `audio.apps` or `audio.outputs` subscribed: the mixer runs only then. */
  "audio.setLevel": { args: { id: string; level: number }; result: null };
  "audio.setMuted": { args: { id: string; muted: boolean }; result: null };
  "audio.setOutput": { args: { id: string }; result: null };
  /** An app's icon as a PNG data URL. */
  "audio.icon": { args: { id: string }; result: string | null };
  /** For every agent's prompts. "terminal" leaves it to the agent's own prompt. Fails with "gone" when it was answered already. */
  "claude.answer": { args: { id: string; answer: "allow" | "deny" | "terminal" }; result: null };
  /**
   * Runs a button. A macro answers when it has finished; pressed again meanwhile, it stops.
   * Fails with "notFound", "missing" (its file is gone), "noOutput", "blocked", "stopped" or "failed".
   */
  "deck.press": { args: { id: string }; result: null };
  /** Files for the PC, `id` a new UUID each; again after a drop is fine. Fails with "noSpace". Like all of `files.*`, since Duri 2.2. */
  "files.offer": { args: { files: { id: string; name: string; size: number }[] }; result: null };
  /** `offset`: how much the phone has, when the file comes from the PC. Fails with "cancelled", "done", "gone", "missing", "changed"… */
  "files.open": { args: { id: string; offset?: number }; result: FileTicket };
  "files.cancel": { args: { id: string }; result: null };
  "files.list": { args: undefined; result: FileEntry[] };
}

export type Method = keyof Methods;

/**
 * Where the track is now. `clockOffset` is PC time minus phone time, so a
 * position stamped by the PC's clock extrapolates on the phone's.
 */
export function currentPosition(s: MusicState, phoneNow: number, clockOffset = 0): number {
  const elapsed = s.playing ? Math.max(0, phoneNow + clockOffset - s.positionUpdatedAt) : 0;
  return Math.max(0, Math.min(s.durationMs, s.positionMs + elapsed));
}
