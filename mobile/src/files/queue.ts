/**
 * Files between this phone and the PC, one at a time: asks the PC for a
 * ticket over the link, has the native code move the file on a connection of
 * its own, and goes on where it stopped after a drop. Plain logic, with the
 * phone's side (files.ts) and the link handed in.
 */
import type { FileEntry, FileTicket } from "@duri/protocol";

export type FileStatus = "waiting" | "running" | "paused" | "done" | "failed" | "cancelled";

export interface PhoneFile {
  id: string;
  name: string;
  size: number;
  /** From this phone to the PC. */
  toPc: boolean;
  /** Where it is here; for one from the PC, once it is whole. */
  uri: string;
  done: number;
  status: FileStatus;
  /** The PC's code, or "disk", "corrupt", "lost". */
  error?: string;
}

export type Moved = "done" | "lost" | "disk" | "corrupt" | "cancelled";

export interface Deps {
  /** Rejects with the PC's code, or "offline". */
  call(method: "files.offer" | "files.open" | "files.cancel" | "files.list", args?: unknown): Promise<unknown>;
  /** Where the PC is now; null while there is no link. */
  pc(): { host: string; port: number } | null;
  move(file: PhoneFile, ticket: FileTicket, uri: string, at: { host: string; port: number }): Promise<Moved>;
  stop(id: string): void;
  /** Where a file from the PC is put together, and how much of it is there. */
  part(id: string, name: string): { uri: string; have: number };
  /** It is whole: gives it its name. */
  keep(id: string, name: string): string;
  /** Nothing of it is needed here any more. */
  discard(file: PhoneFile): void;
  wait(ms: number): Promise<void>;
  changed(): void;
}

const OFFER_MOST = 200;
/** Tries without a single byte before giving up. */
const TRIES = 6;

export const isOver = (f: PhoneFile) => f.status === "done" || f.status === "failed" || f.status === "cancelled";

export class FileQueue {
  files: PhoneFile[] = [];
  /** What the PC has been told about. */
  private offered = new Set<string>();
  private busy = false;

  constructor(private readonly d: Deps) {}

  send(files: { id: string; name: string; size: number; uri: string }[]) {
    this.files = [...this.files, ...files.map((f): PhoneFile => ({ ...f, toPc: true, done: 0, status: "waiting" }))];
    this.d.changed();
    void this.pump();
  }

  /** The link is back, or the PC has something new. */
  async refresh() {
    let list: FileEntry[];
    try {
      list = (await this.d.call("files.list")) as FileEntry[];
    } catch {
      // Offline again, or a Duri from before files.
      return;
    }
    const known = new Set(this.files.map((f) => f.id));
    const there = new Set(list.map((f) => f.id));
    const gone = this.files.filter((f) => !f.toPc && !isOver(f) && f.status !== "running" && !there.has(f.id));
    // One that is running hears it from its own connection.
    for (const f of gone) this.end(f.id, "cancelled");
    const fresh = list.filter((f) => !f.toPc && !known.has(f.id));
    if (fresh.length) {
      this.files = [...this.files, ...fresh.map((f): PhoneFile => ({ ...f, toPc: false, uri: "", done: 0, status: "waiting" }))];
      this.d.changed();
    }
    void this.pump();
  }

  /** Files from the PC that were whole when the app was last open. */
  restore(files: { id: string; name: string; size: number; uri: string }[]) {
    const known = new Set(this.files.map((f) => f.id));
    this.files = [...files.filter((f) => !known.has(f.id)).map((f): PhoneFile => ({ ...f, toPc: false, done: f.size, status: "done" })), ...this.files];
    this.d.changed();
  }

  progress(id: string, done: number) {
    const f = this.find(id);
    if (f?.status === "running") this.set(id, { done });
  }

  cancel(id: string) {
    const f = this.find(id);
    if (!f || isOver(f)) return;
    this.end(id, "cancelled");
    this.d.stop(id);
    this.d.call("files.cancel", { id }).catch(() => {});
  }

  /** Takes it off the list; one from the PC also goes from this phone. */
  dismiss(id: string) {
    const f = this.find(id);
    if (!f || !isOver(f)) return;
    this.d.discard(f);
    this.files = this.files.filter((x) => x.id !== id);
    this.d.changed();
  }

  private find(id: string) {
    return this.files.find((f) => f.id === id);
  }

  private set(id: string, patch: Partial<PhoneFile>) {
    this.files = this.files.map((f) => (f.id === id ? { ...f, ...patch } : f));
    this.d.changed();
  }

  private end(id: string, status: "done" | "failed" | "cancelled", error?: string) {
    const f = this.find(id);
    if (!f || isOver(f)) return;
    this.set(id, { status, error, ...(status === "done" && { done: f.size }) });
    // What was sent was a copy; what came is kept only when it is whole.
    if (f.toPc || status !== "done") this.d.discard(f);
  }

  private async pump() {
    if (this.busy) return;
    this.busy = true;
    try {
      for (;;) {
        const next = this.files.find((f) => !isOver(f));
        if (!next || !this.d.pc()) break;
        await this.carry(next.id);
      }
    } finally {
      this.busy = false;
    }
  }

  /** Tells the PC what is coming, all at once, so it can check there is room. */
  private async offer() {
    const files = this.files.filter((f) => f.toPc && !isOver(f) && !this.offered.has(f.id)).slice(0, OFFER_MOST);
    try {
      await this.d.call("files.offer", { files: files.map(({ id, name, size }) => ({ id, name, size })) });
      for (const f of files) this.offered.add(f.id);
    } catch (e) {
      const code = (e as Error).message;
      if (code !== "offline") for (const f of files) this.end(f.id, "failed", code);
      throw e;
    }
  }

  /** One file to its end, or until the link is gone. */
  private async carry(id: string) {
    let tries = 0;
    let lost = false;
    for (;;) {
      const f = this.find(id);
      if (!f || isOver(f)) return;
      if (tries >= TRIES) {
        this.d.call("files.cancel", { id }).catch(() => {});
        return this.end(id, "failed", "lost");
      }
      if (lost) await this.d.wait(Math.min(tries, 4) * 1000 + 300);
      lost = false;
      const at = this.d.pc();
      if (!at) return this.set(id, { status: "paused" });

      let ticket: FileTicket;
      let uri = f.uri;
      try {
        if (f.toPc && !this.offered.has(id)) await this.offer();
        let offset: number | undefined;
        if (!f.toPc) {
          const part = this.d.part(id, f.name);
          uri = part.uri;
          offset = part.have;
        }
        ticket = (await this.d.call("files.open", { id, offset })) as FileTicket;
      } catch (e) {
        const code = (e as Error).message;
        const now = this.find(id);
        if (!now || isOver(now)) return;
        if (code === "offline") {
          tries++;
          lost = true;
          continue;
        }
        // Duri was restarted: it only needs to hear of it again.
        if (code === "gone" && f.toPc && tries === 0) {
          tries++;
          this.offered.delete(id);
          continue;
        }
        // Its last word got lost on the way.
        if (code === "done" && (f.toPc || this.d.part(id, f.name).have === f.size)) return this.finish(f);
        return code === "cancelled" || code === "gone" ? this.end(id, "cancelled") : this.end(id, "failed", code);
      }
      if (this.find(id)?.status === "cancelled") return;
      this.set(id, { status: "running", done: ticket.offset });
      const result = await this.d.move(f, ticket, uri, at);
      const now = this.find(id);
      if (!now || isOver(now)) return;
      if (result === "done") return this.finish(f);
      if (result === "disk" || result === "corrupt") {
        this.d.call("files.cancel", { id }).catch(() => {});
        return this.end(id, "failed", result);
      }
      tries = now.done > ticket.offset ? 1 : tries + 1;
      lost = true;
      this.set(id, { status: "paused" });
    }
  }

  private finish(f: PhoneFile) {
    if (!f.toPc) {
      try {
        this.set(f.id, { uri: this.d.keep(f.id, f.name) });
      } catch {
        return this.end(f.id, "failed", "disk");
      }
    }
    this.end(f.id, "done");
  }
}

const PICTURES = ["jpg", "jpeg", "png", "heic", "heif", "gif", "webp"];
const FILMS = ["mp4", "mov", "m4v"];

/** Whether the photo library takes it. */
export function isForPhotos(name: string): boolean {
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return name.includes(".") && (PICTURES.includes(ext) || FILMS.includes(ext));
}

/** 0–1 over everything that isn't finished; null when nothing is. */
export function overall(files: PhoneFile[]): number | null {
  const open = files.filter((f) => !isOver(f));
  if (!open.length) return null;
  const size = open.reduce((n, f) => n + f.size, 0);
  return size ? open.reduce((n, f) => n + f.done, 0) / size : 0;
}
