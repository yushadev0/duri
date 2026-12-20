/**
 * Files to and from a paired phone. The backend (src-tauri/src/remote/files.rs)
 * does the work; this mirrors its list and remembers what just finished.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { createStore, useStore } from "../../lib/store";

export type Status = "waiting" | "running" | "paused" | "done" | "failed" | "cancelled";

export interface Transfer {
  id: string;
  device: string;
  /** The phone's name. */
  phone: string;
  /** From the phone to this PC. */
  incoming: boolean;
  name: string;
  size: number;
  done: number;
  /** Bytes a second. */
  speed: number;
  status: Status;
  error: string | null;
  path: string | null;
}

export interface Phone {
  id: string;
  name: string;
}

export interface Snapshot {
  /** Connected now, and able to take files. */
  phones: Phone[];
  transfers: Transfer[];
}

const FRESH_MS = 8000;
const snapshot = createStore<Snapshot>({ phones: [], transfers: [] });
/** Finished moments ago: the island says so, once for all that came together. */
const fresh = createStore<string[]>([]);
/** Nothing that was dropped could be sent (folders). */
const refused = createStore(false);

export const useTransfers = () => useStore(snapshot);
export const useFresh = () => useStore(fresh);
export const useRefused = () => useStore(refused);

const over = (t: Transfer) => t.status === "done" || t.status === "failed" || t.status === "cancelled";

/** On its way, or about to be: one waiting for a phone that isn't there doesn't count. */
export function isActive(t: Transfer, phones: Phone[]): boolean {
  return t.status === "running" || (t.status === "waiting" && phones.some((p) => p.id === t.device));
}

/** Those that ended between two lists. */
export function finished(before: Transfer[], now: Transfer[]): string[] {
  const open = new Set(before.filter((t) => !over(t)).map((t) => t.id));
  return now.filter((t) => open.has(t.id) && (t.status === "done" || t.status === "failed")).map((t) => t.id);
}

export function secondsLeft(t: Transfer): number | null {
  return t.status === "running" && t.speed > 0 ? Math.ceil((t.size - t.done) / t.speed) : null;
}

let started = false;
/** Ended, but others are still on their way. */
let held: string[] = [];

export function startFiles() {
  if (started) return;
  started = true;
  const apply = (next: Snapshot) => {
    held = [...held, ...finished(snapshot.get().transfers, next.transfers)];
    snapshot.set(next);
    if (!held.length || next.transfers.some((t) => isActive(t, next.phones))) return;
    const ids = held;
    held = [];
    fresh.set((f) => [...f, ...ids]);
    setTimeout(() => fresh.set((f) => f.filter((id) => !ids.includes(id))), FRESH_MS);
  };
  invoke<Snapshot>("files_get").then(apply).catch(() => {});
  listen<Snapshot>("files://changed", (e) => apply(e.payload));
}

export const filesActions = {
  async send(phone: string, paths: string[]) {
    const count = await invoke<number>("files_send", { phone, paths }).catch(() => 0);
    refused.set(count === 0);
    if (count === 0) setTimeout(() => refused.set(false), FRESH_MS);
  },
  cancel: (id: string) => invoke("files_cancel", { id }),
  clear: () => invoke("files_clear"),
  open: (path: string) => invoke("convert_open", { path, reveal: false }),
  reveal: (path: string) => invoke("convert_open", { path, reveal: true }),
  dismissFresh: () => fresh.set([]),
};
