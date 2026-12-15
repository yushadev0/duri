/**
 * The Deck's layout, kept on this device: one for portrait, one for
 * landscape (until one is edited, it follows the other, turned). Also whether it is
 * being edited, since Settings can start that too.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { add, DEFAULT_PAGES, prune, readPages, type Grid, type Page, type Size, type TileKind } from "./grid";

export type Orientation = "portrait" | "landscape";
const ORIENTATIONS: Orientation[] = ["portrait", "landscape"];

interface DeckState {
  /** False until the saved layout has been read. */
  ready: boolean;
  layouts: Partial<Record<Orientation, Page[]>>;
  editing: boolean;
  /** Where a new widget goes: the page on screen when + was pressed. */
  target: { orientation: Orientation; pages: Page[]; page: number; grid: Grid } | null;
  /** A page to scroll to, after adding a widget. */
  goTo: number | null;
}

const KEY = "duri.deck";
let state: DeckState = { ready: false, layouts: {}, editing: false, target: null, goTo: null };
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
  set({ editing: false, target: null });
}

export const setTarget = (target: DeckState["target"]) => set({ target });

/** Widgets that show little at 1×1 start wider. */
const WIDE: TileKind[] = ["clock", "music", "volume", "system", "network", "disk"];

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
