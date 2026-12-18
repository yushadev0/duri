/**
 * The Deck's layout, kept on this device: one for portrait, one for
 * landscape (until one is edited, it follows the other, turned). Also whether it is
 * being edited, since Settings can start that too.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { add, DEFAULT_PAGES, find, joins, prune, readPages, type Grid, type Page, type Size, type TileKind } from "./grid";
import { readOptions, type Options } from "./options";

export type Orientation = "portrait" | "landscape";
const ORIENTATIONS: Orientation[] = ["portrait", "landscape"];

/** A tile turned over: which, and where it is in the window. */
export interface Flip {
  id: string;
  size: Size;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DeckState {
  /** False until the saved layout has been read. */
  ready: boolean;
  layouts: Partial<Record<Orientation, Page[]>>;
  editing: boolean;
  /** Where a new widget goes: the page on screen when + was pressed. */
  target: { orientation: Orientation; pages: Page[]; page: number; grid: Grid } | null;
  /** A page to scroll to, after adding a widget. */
  goTo: number | null;
  /** The widget whose settings are open (FlipCard.tsx). */
  flip: Flip | null;
}

const KEY = "duri.deck";
let state: DeckState = { ready: false, layouts: {}, editing: false, target: null, goTo: null, flip: null };
const listeners = new Set<() => void>();

function set(patch: Partial<DeckState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

AsyncStorage.getItem(KEY)
  .then((text) => {
    const raw = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    const layouts: DeckState["layouts"] = {};
    for (const o of ORIENTATIONS) {
      const pages = readPages(raw[o]);
      if (pages) layouts[o] = pages;
    }
    // Version 1 kept only an order, for other columns: landscape starts again from portrait.
    if (raw.v === 1 && layouts.portrait) delete layouts.landscape;
    set({ ready: true, layouts });
  })
  .catch(() => set({ ready: true }));

/** The pages to show, and the orientation they were made in. */
export function layoutFor(layouts: DeckState["layouts"], o: Orientation): { pages: Page[]; from: Orientation } {
  const other = o === "portrait" ? "landscape" : "portrait";
  const from = layouts[o] ? o : layouts[other] ? other : "portrait";
  return { pages: layouts[from] ?? DEFAULT_PAGES, from };
}

export function savePages(orientation: Orientation, pages: Page[]) {
  set({ layouts: { ...state.layouts, [orientation]: pages } });
  AsyncStorage.setItem(KEY, JSON.stringify({ v: 2, ...state.layouts })).catch(() => {});
}

export const startEditing = () => set({ editing: true });

/** Empty pages stay while editing (tiles can be dropped on them) and go when it ends. */
export function stopEditing() {
  for (const o of ORIENTATIONS) {
    const pages = state.layouts[o];
    if (pages?.some((p) => !p.length)) savePages(o, prune(pages));
  }
  set({ editing: false, target: null, flip: null });
}

export const openSettings = (flip: Flip) => set({ flip });
export const closeSettings = () => set({ flip: null });

/** A tile by its id, whichever layout it is in. */
export const itemOf = (id: string) => ORIENTATIONS.map((o) => find(state.layouts[o] ?? [], id)).find(Boolean) ?? find(DEFAULT_PAGES, id);

/** Whether Lyrics is drawn as one with a Music widget, in a layout that was saved. */
export const isJoined = (id: string) => ORIENTATIONS.some((o) => state.layouts[o]?.some((page) => joins(page, 1).has(id)));

/** What was set on a widget's back, in both layouts: it is the same widget in each. */
export function setOptions(id: string, options: Options) {
  const change = (pages: Page[]) =>
    pages.map((p) =>
      p.map((i) => {
        if (i.id !== id) return i;
        const { options: _, ...rest } = i;
        const next = readOptions(i.kind, options);
        return next ? { ...rest, options: next } : rest;
      }),
    );
  const saved = ORIENTATIONS.filter((o) => state.layouts[o]);
  // Never edited: the default layout, made for portrait, becomes the person's own.
  if (!saved.length) return savePages("portrait", change(DEFAULT_PAGES));
  for (const o of saved) savePages(o, change(state.layouts[o]!));
}

export const setTarget = (target: DeckState["target"]) => set({ target });

/** Widgets that show little at 1×1 start wider. */
const WIDE: TileKind[] = ["clock", "music", "lyrics", "volume", "mixer", "system", "network", "disk"];

/** A widget, or one of the PC's buttons by its id. */
export function addTile(kind: TileKind, button?: string) {
  const { target } = state;
  if (!target) return;
  const id = `${kind}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const size: Size = WIDE.includes(kind) ? "2x1" : "1x1";
  const next = add(target.pages, { id, kind, ...(button && { button }), size }, target.page, target.grid);
  savePages(target.orientation, next.pages);
  set({ goTo: next.page });
}

export const arrived = () => set({ goTo: null });

export function useDeck(): DeckState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
