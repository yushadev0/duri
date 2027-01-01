/**
 * The Deck's grid, as plain functions (no React). Every tile has its own
 * place on its page, and gaps stay. Whatever is put down keeps the place it
 * was given; tiles in its way go to the nearest free one, or to the next
 * page when there is none.
 */
import { readOptions, type Options } from "./options";

/** How busy the PC is (system.tsx). */
export const SYSTEM_KINDS = ["system", "cpu", "gpu", "ram", "network", "disk", "temp"] as const;
export type SystemKind = (typeof SYSTEM_KINDS)[number];
export const POWER_KINDS = ["sleep", "shutdown"] as const;
export type PowerKind = (typeof POWER_KINDS)[number];
export type WidgetKind = "clock" | "date" | "weather" | "music" | "lyrics" | "volume" | "mixer" | "files" | "agents" | "stopwatch" | "timer" | "fps" | SystemKind | PowerKind;
export const WIDGETS: WidgetKind[] = ["clock", "date", "weather", "music", "lyrics", "volume", "mixer", "files", "agents", "stopwatch", "timer", "fps", ...SYSTEM_KINDS, ...POWER_KINDS];

/** "button" is one made on the PC; `Item.button` says which. */
export type TileKind = WidgetKind | "button";

export type Size = "1x1" | "2x1" | "2x2";
export const SIZES: Size[] = ["1x1", "2x1", "2x2"];

export interface Item {
  id: string;
  kind: TileKind;
  /** The PC's id for it, when `kind` is "button". */
  button?: string;
  /** What was set on its back. */
  options?: Options;
  size: Size;
  /** Its top left cell; -1 when it has no place yet (it gets the first free one). */
  col: number;
  row: number;
}
export type Page = Item[];

export interface Grid {
  cols: number;
  rows: number;
  /** A 1×1 tile's side, in points. */
  cell: number;
  /** Where the first tile starts: the grid is centred in its space. */
  left: number;
  top: number;
}
type Cells = Pick<Grid, "cols" | "rows">;

export const GAP = 12;
export const MARGIN = 16;

export const spanOf = (size: Size) => ({ w: size === "1x1" ? 1 : 2, h: size === "2x2" ? 2 : 1 });

/** A tile's width and height in points. */
export function tileSize(size: Size, cell: number) {
  const { w, h } = spanOf(size);
  return { width: w * cell + (w - 1) * GAP, height: h * cell + (h - 1) * GAP };
}

/**
 * Columns for a window, upright and on its side: about 3 and 6 on a phone, 4
 * and 8 on a tablet. Twice as many on the side, so a turned page keeps its
 * rows whole (`turn`); the same number when the window is too square for that.
 */
export function columnsFor(short: number, long: number) {
  const portrait = Math.max(2, Math.floor((short - 2 * MARGIN + GAP) / ((short < 600 ? 100 : 160) + GAP)));
  const half = (long - 2 * MARGIN + GAP) / (2 * portrait) - GAP;
  return { portrait, landscape: half >= 88 ? 2 * portrait : portrait };
}

/** The grid for a space of this size: as many rows as fit, at least 2. */
export function gridFor(width: number, height: number, cols: number): Grid {
  const wide = Math.floor((width - 2 * MARGIN + GAP) / cols - GAP);
  const cell = Math.max(1, Math.min(wide, Math.floor((height - GAP) / 2)));
  const rows = Math.max(2, Math.floor((height + GAP) / (cell + GAP)));
  const span = (n: number) => n * (cell + GAP) - GAP;
  return { cols, rows, cell, left: (width - span(cols)) / 2, top: Math.max(0, (height - span(rows)) / 2) };
}

/** Gives every tile a place: its own when that is free, else the nearest. `rest` is what found no room. */
export function arrange(items: Page, { cols, rows }: Cells): { page: Page; rest: Page } {
  const taken = Array.from({ length: rows }, () => new Array<boolean>(cols).fill(false));
  const page: Page = [];
  const free = (col: number, row: number, { w, h }: { w: number; h: number }) => {
    if (col < 0 || row < 0 || col + w > cols || row + h > rows) return false;
    for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) if (taken[r][c]) return false;
    return true;
  };
  const take = (item: Item, col: number, row: number) => {
    const { w, h } = spanOf(item.size);
    for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) taken[r][c] = true;
    page.push(item.col === col && item.row === row ? item : { ...item, col, row });
  };
  // First those that can stay, so only tiles in the way move.
  const moving = items.filter((item) => {
    if (!free(item.col, item.row, spanOf(item.size))) return true;
    take(item, item.col, item.row);
    return false;
  });
  const rest: Page = [];
  for (const item of moving) {
    const span = spanOf(item.size);
    let best: { col: number; row: number; away: number } | null = null;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        if (!free(col, row, span)) continue;
        const away = item.col < 0 ? 0 : Math.hypot(col - item.col, row - item.row);
        if (!best || away < best.away) best = { col, row, away };
      }
    }
    if (best) take(item, best.col, best.row);
    else rest.push(item);
  }
  return { page, rest };
}

/** Pages that all fit: what has no room goes to the next page, or a new one at the end. */
export function paginate(pages: Page[], cells: Cells): Page[] {
  const out: Page[] = [];
  let carry: Page = [];
  for (let i = 0; i < pages.length || carry.length; i++) {
    const { page, rest } = arrange([...(pages[i] ?? []), ...carry], cells);
    out.push(page);
    carry = rest;
  }
  return out;
}

export const prune = (pages: Page[]): Page[] => pages.filter((p) => p.length);

export const pageOf = (pages: Page[], id: string) => pages.findIndex((p) => p.some((i) => i.id === id));

export const find = (pages: Page[], id: string) => pages.flat().find((i) => i.id === id);

export const remove = (pages: Page[], id: string): Page[] => pages.map((p) => p.filter((i) => i.id !== id));

/** Puts a tile at a place (kept inside the page), maybe in another size, and moves what is in its way. */
export function put(pages: Page[], id: string, to: { page: number; col: number; row: number; size?: Size }, cells: Cells): Page[] {
  const item = find(pages, id);
  if (!item) return pages;
  const size = to.size ?? item.size;
  const { w, h } = spanOf(size);
  const col = Math.min(cells.cols - w, Math.max(0, to.col));
  const row = Math.min(cells.rows - h, Math.max(0, to.row));
  const out = remove(pages, id);
  while (out.length <= to.page) out.push([]);
  out[to.page] = [{ ...item, size, col, row }, ...out[to.page]];
  return paginate(out, cells);
}

export function resize(pages: Page[], id: string, size: Size, cells: Cells): Page[] {
  const item = find(pages, id);
  return item ? put(pages, id, { page: pageOf(pages, id), col: item.col, row: item.row, size }, cells) : pages;
}

/** One cell on or back, over the ends of rows and pages: moving without dragging. */
export function step(pages: Page[], id: string, by: 1 | -1, cells: Cells): Page[] {
  const item = find(pages, id);
  if (!item) return pages;
  const { w, h } = spanOf(item.size);
  const last = { col: cells.cols - w, row: cells.rows - h };
  let page = pageOf(pages, id);
  let { col, row } = item;
  col += by;
  if (col < 0 || col > last.col) {
    row += by;
    col = by > 0 ? 0 : last.col;
  }
  if (row < 0 || row > last.row) {
    page += by;
    row = by > 0 ? 0 : last.row;
  }
  return page < 0 || page >= pages.length ? pages : put(pages, id, { page, col, row }, cells);
}

/** Adds a tile to the first page, from `page` on, with room for it, so nothing else moves. */
export function add(pages: Page[], item: Omit<Item, "col" | "row">, page: number, cells: Cells): { pages: Page[]; page: number } {
  const tile: Item = { ...item, col: -1, row: -1 };
  for (let i = Math.max(0, page); i < pages.length; i++) {
    const on = arrange([...pages[i], tile], cells);
    if (!on.rest.length) return { pages: pages.map((p, n) => (n === i ? on.page : p)), page: i };
  }
  return { pages: [...pages, arrange([tile], cells).page], page: pages.length };
}

/**
 * The cell for a dragged tile whose centre is at (x, y), in points from the
 * page's corner. `current` wins when it is nearly as close, so tiles don't
 * flicker between two places.
 */
export function cellAt(size: Size, x: number, y: number, grid: Grid, current?: { col: number; row: number } | null) {
  const { width, height } = tileSize(size, grid.cell);
  const { w, h } = spanOf(size);
  const pick = (v: number, max: number, now?: number) => (now !== undefined && Math.abs(v - now) < 0.6 ? now : Math.min(max, Math.max(0, Math.round(v))));
  return {
    col: pick((x - width / 2 - grid.left) / (grid.cell + GAP), grid.cols - w, current?.col),
    row: pick((y - height / 2 - grid.top) / (grid.cell + GAP), grid.rows - h, current?.row),
  };
}

const bottom = (page: Page) => page.reduce((max, i) => Math.max(max, i.row + spanOf(i.size).h), 0);

/** Upright to on its side: the lower rows go to the right of the upper ones. */
function beside(page: Page, cols: number): Page {
  const height = bottom(page);
  // The most even cut that goes through no tile.
  let cut = height;
  for (let k = height - 1; k > 0; k--) {
    const through = page.some((i) => i.row < k && i.row + spanOf(i.size).h > k);
    if (!through && Math.max(k, height - k) < Math.max(cut, height - cut)) cut = k;
  }
  return page.map((i) => (i.row < cut ? i : { ...i, row: i.row - cut, col: i.col + cols }));
}

/** And back: the right half goes under the left one. */
function under(page: Page, cols: number): Page {
  const height = bottom(page.filter((i) => i.col < cols));
  return page.map((i) => (i.col < cols ? { ...i, col: Math.min(i.col, cols - spanOf(i.size).w) } : { ...i, col: i.col - cols, row: i.row + height }));
}

/** The same pages for the device turned, from `from` columns: tiles that sit together stay together. */
export function turn(pages: Page[], from: number, to: Cells): Page[] {
  const placed = paginate(pages, { cols: from, rows: 99 });
  if (to.cols === from * 2) return paginate(placed.map((p) => beside(p, from)), to);
  if (to.cols * 2 === from) return paginate(placed.map((p) => under(p, to.cols)), to);
  return paginate(placed, to);
}

/** Top to bottom, left to right. */
export const readingOrder = (a: Item, b: Item) => a.row - b.row || a.col - b.col;

/** The size whose tile comes nearest to `width` × `height` points. */
export function nearestSize(width: number, height: number, cell: number): Size {
  const away = (size: Size) => {
    const t = tileSize(size, cell);
    return Math.hypot(t.width - width, t.height - height);
  };
  return SIZES.reduce((a, b) => (away(b) < away(a) ? b : a));
}

export const nextSize = (size: Size): Size => SIZES[(SIZES.indexOf(size) + 1) % SIZES.length];

/** A tile's part in two drawn as one, in points: where it starts, and how tall both are. */
export interface Join {
  part: "top" | "bottom";
  from: number;
  full: number;
  /** Both as the Lyrics widget says: on the theme's tile, and without the picture of the cover. */
  plain: boolean;
  bare: boolean;
}

/** Lyrics with Music right under them, both two wide: drawn as one tile, unless that was turned off. They stay two in the layout. */
export function joins(page: Page, cell: number): Map<string, Join> {
  const out = new Map<string, Join>();
  for (const top of page) {
    if (top.kind !== "lyrics" || top.size === "1x1" || top.options?.join === false) continue;
    const { h } = spanOf(top.size);
    const under = page.find((i) => i.kind === "music" && i.size !== "1x1" && i.col === top.col && i.row === top.row + h);
    if (!under) continue;
    const from = tileSize(top.size, cell).height + GAP;
    const full = from + tileSize(under.size, cell).height;
    const look = { plain: top.options?.background === "theme", bare: top.options?.cover === false };
    out.set(top.id, { part: "top", from: 0, full, ...look });
    out.set(under.id, { part: "bottom", from, full, ...look });
  }
  return out;
}

/** Without places: they fill the first rows, on 3 columns as on 4. */
export const DEFAULT_PAGES: Page[] = [
  [
    { id: "clock", kind: "clock", size: "2x1", col: -1, row: -1 },
    { id: "date", kind: "date", size: "1x1", col: -1, row: -1 },
    { id: "music", kind: "music", size: "2x1", col: -1, row: -1 },
    { id: "weather", kind: "weather", size: "1x1", col: -1, row: -1 },
    { id: "volume", kind: "volume", size: "2x1", col: -1, row: -1 },
  ],
];

/** Stored pages, keeping only tiles this version knows; null when there is nothing usable. */
export function readPages(raw: unknown): Page[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  return prune(
    raw.map((page) =>
      (Array.isArray(page) ? page : []).flatMap((v: unknown) => {
        const i = (v && typeof v === "object" ? v : {}) as Partial<Item>;
        if (typeof i.id !== "string" || seen.has(i.id) || !(i.kind === "button" ? typeof i.button === "string" : WIDGETS.includes(i.kind as WidgetKind)) || !SIZES.includes(i.size as Size)) return [];
        seen.add(i.id);
        const options = readOptions(i.kind!, i.options);
        const placed = Number.isInteger(i.col) && Number.isInteger(i.row);
        return [{ id: i.id, kind: i.kind as TileKind, ...(i.kind === "button" && { button: i.button }), ...(options && { options }), size: i.size as Size, col: placed ? i.col! : -1, row: placed ? i.row! : -1 }];
      }),
    ),
  );
}

/**
 * The days of a month in weeks, null outside it. `firstWeekday`: 1 is
 * Sunday, 2 Monday, as expo-localization counts.
 */
export function monthWeeks(year: number, month: number, firstWeekday: number): (number | null)[][] {
  const lead = (new Date(year, month, 1).getDay() - (firstWeekday - 1) + 7) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells = [...new Array<null>(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)] as (number | null)[];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}
