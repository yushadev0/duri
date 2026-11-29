/**
 * Video state: the backend's snapshot (tools, downloads) plus the link that
 * is being looked at ("draft"): what the page holds and what to take.
 * Backend: src-tauri/src/apps/video/.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createStore, useStore } from "../../lib/store";

export type Kind = "video" | "audio";
export type AudioFormat = "mp3" | "m4a";

export type Tools =
  | { state: "missing" }
  | { state: "downloading"; progress: number }
  | { state: "ready" }
  | { state: "failed"; error: string };

export type JobStatus = "queued" | "running" | "done" | "failed" | "cancelled";

export interface Options {
  kind: Kind;
  maxHeight: number | null;
  audioFormat: AudioFormat;
}

export interface Job {
  id: number;
  url: string;
  title: string;
  thumbnail: string | null;
  options: Options;
  status: JobStatus;
  progress: number | null;
  downloaded: number;
  total: number | null;
  speed: number;
  finishing: boolean;
  output: string | null;
  error: string | null;
  startedAt: number | null;
}

export interface Snapshot {
  tools: Tools;
  ffmpeg: boolean;
  ytDlpVersion: string | null;
  jobs: Job[];
  packageBytes: number;
  ffmpegBytes: number;
}

export interface Quality {
  height: number;
  size: number | null;
}

export interface Entry {
  url: string;
  title: string | null;
  duration: number | null;
}

export interface Info {
  url: string;
  title: string | null;
  uploader: string | null;
  duration: number | null;
  thumbnail: string | null;
  site: string | null;
  qualities: Quality[];
  audioSize: number | null;
  entries: Entry[] | null;
  /** For a playlist reached through one of its videos: that video's address. */
  focus: string | null;
}

export interface Draft {
  url: string;
  /** Null while yt-dlp reads the page (or the tools aren't there yet). */
  info: Info | null;
  error: string | null;
  kind: Kind;
  /** "best" or a height. */
  quality: number | "best";
  audioFormat: AudioFormat;
  /** Playlist videos to download, by address. */
  selected: string[];
}

const snapshot = createStore<Snapshot>({
  tools: { state: "missing" },
  ffmpeg: false,
  ytDlpVersion: null,
  jobs: [],
  packageBytes: 0,
  ffmpegBytes: 0,
});
const draft = createStore<Draft | null>(null);
/** Downloads that just finished: the island bounces and shows them for a moment. */
const fresh = createStore<number[]>([]);

export const useVideo = () => useStore(snapshot);
export const useDraft = () => useStore(draft);
export const useFresh = () => useStore(fresh);

/** Both halves are there: yt-dlp (+ QuickJS) and the Converter's ffmpeg. */
export const isReady = (s: Snapshot) => s.tools.state === "ready" && s.ffmpeg;

/** How long a finished download holds the island open. */
const FRESH_MS = 8000;
/** Offered for playlists, where the qualities of each video aren't known. */
export const STANDARD_HEIGHTS = [2160, 1440, 1080, 720, 480, 360];

const PREFS_KEY = "duri.video.prefs";
interface Prefs {
  kind: Kind;
  quality: number | "best";
  audioFormat: AudioFormat;
}
function loadPrefs(): Prefs {
  const fallback: Prefs = { kind: "video", quality: "best", audioFormat: "mp3" };
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "null");
    if (p && typeof p === "object") {
      return {
        kind: p.kind === "audio" ? "audio" : "video",
        quality: typeof p.quality === "number" ? p.quality : "best",
        audioFormat: p.audioFormat === "m4a" ? "m4a" : "mp3",
      };
    }
  } catch {
    // Unavailable or damaged: start fresh.
  }
  return fallback;
}
function savePrefs(d: Draft) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ kind: d.kind, quality: d.quality, audioFormat: d.audioFormat }));
  } catch {
    // Not remembered; fine.
  }
}

/** Heights the quality picker offers for this page. */
export function heightsFor(info: Info | null): number[] {
  if (!info) return [];
  if (info.entries) return STANDARD_HEIGHTS;
  return info.qualities.map((q) => q.height).filter((h) => h >= 144);
}

/** The height that will be asked for: a remembered one the video lacks falls back to the best. */
export function chosenHeight(d: Draft): number | null {
  return d.quality !== "best" && heightsFor(d.info).includes(d.quality) ? d.quality : null;
}

/** Roughly how big the download is, when the site tells (single videos only). */
export function estimate(d: Draft): number | null {
  const info = d.info;
  if (!info || info.entries) return null;
  if (d.kind === "audio" || info.qualities.length === 0) return info.audioSize;
  const h = chosenHeight(d);
  const q = h === null ? info.qualities[0] : info.qualities.find((x) => x.height === h);
  return q?.size ?? null;
}

let seq = 0;
async function inspect(url: string) {
  const mine = ++seq;
  try {
    const info = await invoke<Info>("video_inspect", { url });
    if (mine !== seq) return;
    draft.set((d) => (d && d.url === url ? { ...d, info, error: null, selected: info.entries?.map((e) => e.url) ?? [] } : d));
  } catch (e) {
    if (mine !== seq) return;
    draft.set((d) => (d && d.url === url ? { ...d, error: String(e) } : d));
  }
}

let started = false;
export function startVideo() {
  if (started) return;
  started = true;
  const apply = (next: Snapshot) => {
    const before = new Map(snapshot.get().jobs.map((j) => [j.id, j.status]));
    const finished = next.jobs
      .filter((j) => (j.status === "done" || j.status === "failed") && before.get(j.id) && before.get(j.id) !== j.status)
      .map((j) => j.id);
    const wasReady = isReady(snapshot.get());
    snapshot.set(next);
    if (finished.length) {
      fresh.set((f) => [...f, ...finished]);
      setTimeout(() => fresh.set((f) => f.filter((id) => !finished.includes(id))), FRESH_MS);
    }
    // The tools just arrived: read the link that was waiting for them.
    const d = draft.get();
    if (!wasReady && isReady(next) && d && !d.info && !d.error) inspect(d.url);
  };
  const refresh = () => invoke<Snapshot>("video_get").then(apply).catch(() => {});
  refresh();
  listen<Snapshot>("video://changed", (e) => apply(e.payload));
  // ffmpeg belongs to the Converter: it can arrive or be removed there.
  let ffmpeg: string | null = null;
  listen<{ tools: { state: string } }>("convert://changed", (e) => {
    if (e.payload.tools.state === ffmpeg) return;
    ffmpeg = e.payload.tools.state;
    refresh();
  });
}

export const videoActions = {
  /** A link pasted, typed or dropped on the island. */
  open(url: string) {
    const prefs = loadPrefs();
    draft.set({ url, info: null, error: null, kind: prefs.kind, quality: prefs.quality, audioFormat: prefs.audioFormat, selected: [] });
    if (isReady(snapshot.get())) inspect(url);
  },
  /** Reads the clipboard and opens the link on it; false when there is none. */
  async paste(): Promise<boolean> {
    const link = await invoke<string | null>("video_clipboard_link").catch(() => null);
    if (link) videoActions.open(link);
    return !!link;
  },
  close: () => {
    seq++;
    draft.set(null);
  },
  retry() {
    const d = draft.get();
    if (!d) return;
    draft.set({ ...d, error: null, info: null });
    inspect(d.url);
  },
  set(patch: Partial<Pick<Draft, "kind" | "quality" | "audioFormat">>) {
    draft.set((d) => {
      if (!d) return d;
      const next = { ...d, ...patch };
      savePrefs(next);
      return next;
    });
  },
  toggle(url: string) {
    draft.set((d) => (d ? { ...d, selected: d.selected.includes(url) ? d.selected.filter((u) => u !== url) : [...d.selected, url] } : d));
  },
  /** Only the video the playlist was opened from. */
  onlyFocus() {
    draft.set((d) => (d?.info?.focus ? { ...d, selected: [d.info.focus] } : d));
  },
  toggleAll() {
    draft.set((d) => {
      const all = d?.info?.entries?.map((e) => e.url) ?? [];
      return d ? { ...d, selected: d.selected.length === all.length ? [] : all } : d;
    });
  },
  /** Queues the draft's video(s) and closes it. */
  async download() {
    const d = draft.get();
    const info = d?.info;
    if (!d || !info) return;
    const entries = info.entries;
    const items = entries
      ? entries.filter((e) => d.selected.includes(e.url)).map((e) => ({ url: e.url, title: e.title, thumbnail: null, size: null }))
      : [{ url: info.url || d.url, title: info.title, thumbnail: info.thumbnail, size: estimate(d) }];
    if (!items.length) return;
    // A page with sound only (SoundCloud) can only be audio.
    const kind: Kind = !entries && info.qualities.length === 0 ? "audio" : d.kind;
    const options: Options = { kind, maxHeight: kind === "video" ? chosenHeight(d) : null, audioFormat: d.audioFormat };
    seq++;
    draft.set(null);
    await invoke("video_start", { items, options });
  },
  install: () => invoke("video_install"),
  cancelInstall: () => invoke("video_cancel_install"),
  uninstall: () => invoke("video_uninstall"),
  update: () => invoke<string | null>("video_update"),
  cancel: (id: number) => invoke("video_cancel", { id }),
  clear: () => invoke("video_clear"),
  reveal: (path: string) => invoke("convert_open", { path, reveal: true }),
  openFile: (path: string) => invoke("convert_open", { path, reveal: false }),
  dismissFresh: () => fresh.set([]),
};

/** Seconds as "1:05" or "1:02:03". */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** "24 MB", "1.3 GB", "830 KB". */
export function formatBytes(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  if (bytes >= 1e6) return `${Math.round(bytes / 1e6)} MB`;
  return `${Math.max(1, Math.round(bytes / 1e3))} KB`;
}

/** "1080p", "2160p 4K". */
export function heightLabel(h: number): string {
  return `${h}p${h >= 2160 ? " 4K" : h >= 1440 ? " 2K" : ""}`;
}

/** Seconds left at the current speed, once it is known. */
export function secondsLeft(job: Job): number | null {
  if (job.status !== "running" || job.finishing || !job.total || job.speed <= 0) return null;
  return Math.max(0, (job.total - job.downloaded) / job.speed);
}

/** "youtube.com" from a link, for a short line. */
export function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
