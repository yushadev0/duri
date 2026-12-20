/**
 * The phone's side of files (queue.ts): picking them, where those from the PC
 * are kept, saving and sharing them. A file from the PC stays in the app's
 * own folder until it is taken off the list, also when the app is closed.
 */
import { randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { launchImageLibraryAsync, UIImagePickerPreferredAssetRepresentationMode } from "expo-image-picker";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import { router, usePathname } from "expo-router";
import { clearSharedPayloads, getResolvedSharedPayloadsAsync, shareAsync } from "expo-sharing";
import { useEffect, useRef, useSyncExternalStore } from "react";
import DuriNative from "../../modules/duri-native";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { FileQueue, isOver, type Deps, type PhoneFile } from "./queue";

/** What the link gives; null before the app has drawn. */
let link: Pick<Deps, "call" | "pc"> | null = null;

const PART = ".duri.part";
const received = () => new Directory(Paths.document, "received");
/** Each in a folder of its own, so two of one name don't meet. */
const folder = (id: string) => new Directory(received(), id.replace(/[^A-Za-z0-9-]/g, ""));
const named = (name: string) => name.replace(/[/\\\0]/g, "_");
const remove = (what: File | Directory) => {
  try {
    if (what.exists) what.delete();
  } catch {
    // Not ours to delete (a file picked where it is), or gone.
  }
};

const listeners = new Set<() => void>();
let awake = false;

const queue = new FileQueue({
  call: (method, args) => (link ? link.call(method, args) : Promise.reject(new Error("offline"))),
  pc: () => link?.pc() ?? null,
  move: async (f, ticket, uri, at) =>
    DuriNative ? DuriNative.transfer({ id: f.id, ...at, ticket: ticket.ticket, up: ticket.up, down: ticket.down, send: f.toPc, uri, offset: ticket.offset, size: ticket.size }).catch(() => "lost" as const) : "disk",
  stop: (id) => DuriNative?.cancelTransfer(id),
  part: (id, name) => {
    folder(id).create({ intermediates: true, idempotent: true });
    const file = new File(folder(id), named(name) + PART);
    return { uri: file.uri, have: file.exists ? file.size : 0 };
  },
  keep: (id, name) => {
    const to = new File(folder(id), named(name));
    remove(to);
    new File(folder(id), named(name) + PART).moveSync(to);
    return new File(folder(id), named(name)).uri;
  },
  discard: (f) => {
    if (!f.toPc) remove(folder(f.id));
    // The pickers and the share sheet leave copies in the cache.
    else if (f.uri.startsWith(Paths.cache.uri)) remove(new File(f.uri));
  },
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
  changed: () => {
    // The screen going off would stop it.
    const busy = queue.files.some((f) => f.status === "running");
    if (busy !== awake) {
      awake = busy;
      (busy ? activateKeepAwakeAsync("files") : deactivateKeepAwake("files")).catch(() => {});
    }
    listeners.forEach((l) => l());
  },
});

DuriNative?.addListener("onProgress", ({ id, done }) => queue.progress(id, done));

/** What was whole when the app closed; what wasn't, the PC offers again. */
function restore() {
  try {
    const found = !received().exists
      ? []
      : received()
          .list()
          .flatMap((d) => {
            const file = d instanceof Directory ? d.list().find((f): f is File => f instanceof File && !f.name.endsWith(PART)) : undefined;
            return file ? [{ id: d.name, name: file.name, size: file.size, uri: file.uri }] : [];
          });
    if (found.length) queue.restore(found);
  } catch {
    // Nothing to show, then.
  }
}
restore();

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useFiles = (): PhoneFile[] => useSyncExternalStore(subscribe, () => queue.files);

export const cancelFile = (id: string) => queue.cancel(id);
export const dismissFile = (id: string) => queue.dismiss(id);
/** Takes what was sent, or didn't make it, off the list. Files from the PC stay until each is dealt with. */
export const clearSent = () => queue.files.filter((f) => isOver(f) && (f.toPc || f.status !== "done")).forEach((f) => queue.dismiss(f.id));

interface Picked {
  uri: string;
  name?: string | null;
  size?: number | null;
}

/** False when none of them could be read. */
function send(picked: Picked[]): boolean {
  const files = picked.flatMap(({ uri, name, size }) => {
    try {
      const file = new File(uri);
      const bytes = file.size || size;
      if (!file.exists || typeof bytes !== "number") return [];
      return [{ id: randomUUID(), uri, name: name || file.name, size: bytes }];
    } catch {
      return [];
    }
  });
  if (files.length) queue.send(files);
  return files.length > 0;
}

/** Null when the person chose none; false when they couldn't be read. */
export async function sendPhotos(): Promise<boolean | null> {
  const picked = await launchImageLibraryAsync({
    mediaTypes: ["images", "videos"],
    allowsMultipleSelection: true,
    quality: 1,
    // As they are, not turned into JPEG.
    preferredAssetRepresentationMode: UIImagePickerPreferredAssetRepresentationMode.Current,
  });
  return picked.canceled ? null : send(picked.assets.map((a) => ({ uri: a.uri, name: a.fileName, size: a.fileSize })));
}

export async function sendFiles(): Promise<boolean | null> {
  const picked = await File.pickFileAsync({ multipleFiles: true });
  return picked.canceled ? null : send(picked.result.map((f) => ({ uri: f.uri })));
}

/** What another app shared with Duri. False when there was no file in it. */
export async function sendShared(): Promise<boolean> {
  const shared = await getResolvedSharedPayloadsAsync();
  clearSharedPayloads();
  return send(
    shared.flatMap((p) => (p.contentUri && p.contentType !== "website" && p.contentType !== "text" ? [{ uri: p.contentUri, name: p.originalName, size: p.contentSize }] : [])),
  );
}

export const shareFile = (f: PhoneFile) => shareAsync(f.uri);
/** Null when they changed their mind; rejects when it didn't work. */
export const saveFile = async (f: PhoneFile, where: "photos" | "files"): Promise<true | null> => {
  if (!DuriNative) throw new Error("native");
  return (await (where === "photos" ? DuriNative.saveToPhotos(f.uri, f.name) : DuriNative.saveToFiles(f.uri, f.name))) || null;
};

/** Never over these: they are in the middle of something. */
const STAY = ["/files", "/pair", "/welcome"];

/** Gives the queue the link, and opens the Files screen when the PC sends something. */
export function FilesRunner() {
  const { call, status, pc } = useLink();
  const news = useTopic("files");
  const files = useFiles();
  const pathname = usePathname();
  const path = useRef(pathname);
  path.current = pathname;
  const host = status.state === "connected" ? status.host : null;

  useEffect(() => {
    const port = pc?.port;
    link = { call: call as Deps["call"], pc: () => (host && port ? { host, port } : null) };
    if (host) void queue.refresh();
  }, [call, host, pc?.port, news]);

  const coming = files.filter((f) => !f.toPc && !isOver(f)).length;
  const before = useRef(0);
  useEffect(() => {
    if (coming > before.current && !STAY.includes(path.current)) router.push("/files");
    before.current = coming;
  }, [coming]);
  return null;
}
