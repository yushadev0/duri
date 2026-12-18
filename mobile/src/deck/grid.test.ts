import { describe, expect, it } from "vitest";
import { add, arrange, cellAt, columnsFor, DEFAULT_PAGES, GAP, gridFor, joins, monthWeeks, nearestSize, paginate, prune, put, readPages, resize, spanOf, step, turn, type Item, type Page, type Size } from "./grid";

const tile = (id: string, size: Size = "1x1", col = -1, row = -1): Item => ({ id, kind: "clock", size, col, row });
/** Where each tile is: { a: "page:col,row" }. */
const at = (pages: Page[]) => Object.fromEntries(pages.flatMap((p, n) => p.map((i) => [i.id, `${n}:${i.col},${i.row}`])));

function noOverlap(pages: Page[], cols: number, rows: number) {
  for (const page of pages) {
    const taken = new Set<string>();
    for (const i of page) {
      const { w, h } = spanOf(i.size);
      expect(i.col >= 0 && i.row >= 0 && i.col + w <= cols && i.row + h <= rows).toBe(true);
      for (let r = i.row; r < i.row + h; r++) {
        for (let c = i.col; c < i.col + w; c++) {
          expect(taken.has(`${r},${c}`)).toBe(false);
          taken.add(`${r},${c}`);
        }
      }
    }
  }
}

describe("the grid", () => {
  it.each([
    ["iPhone", 393, 852, 3, 6],
    ["small phone", 320, 568, 2, 4],
    ["Android phone", 360, 800, 3, 6],
    ["iPad", 820, 1180, 4, 8],
    ["iPad mini", 744, 1133, 4, 8],
    ["a nearly square window", 780, 800, 4, 4],
  ])("%s", (_, short, long, portrait, landscape) => expect(columnsFor(short, long)).toEqual({ portrait, landscape }));

  it.each([
    [393, 659, 3],
    [750, 269, 6],
    [568, 190, 4],
    [1180, 670, 8],
  ])("fits %i × %i and is centred", (w, h, cols) => {
    const g = gridFor(w, h, cols);
    const height = g.rows * (g.cell + GAP) - GAP;
    const width = g.cols * (g.cell + GAP) - GAP;
    expect(height).toBeLessThanOrEqual(h);
    expect(width).toBeLessThanOrEqual(w);
    expect(g.top * 2 + height).toBeCloseTo(h);
    expect(g.left * 2 + width).toBeCloseTo(w);
  });
});

describe("pages", () => {
  const cells = { cols: 3, rows: 3 };

  it("keeps places and gaps", () => {
    const page = [tile("a", "1x1", 2, 2), tile("b", "2x1", 0, 1)];
    expect(arrange(page, cells)).toEqual({ page, rest: [] });
  });

  it("gives the default layout its first rows", () => {
    expect(at(paginate(DEFAULT_PAGES, { cols: 3, rows: 5 }))).toEqual({ clock: "0:0,0", date: "0:2,0", music: "0:0,1", weather: "0:2,1", volume: "0:0,2" });
    expect(at(paginate(DEFAULT_PAGES, { cols: 4, rows: 5 }))).toEqual({ clock: "0:0,0", date: "0:2,0", weather: "0:3,0", music: "0:0,1", volume: "0:2,1" });
  });

  it("moves what doesn't fit to the next page, losing nothing", () => {
    const out = paginate([[tile("a", "2x2"), tile("b", "2x2"), tile("c", "2x2")], [tile("d")]], cells);
    expect(out.flat()).toHaveLength(4);
    noOverlap(out, 3, 3);
    expect(at(paginate(out, cells))).toEqual(at(out));
  });

  it("keeps empty pages until pruned", () => {
    expect(paginate([[tile("a")], []], cells)).toHaveLength(2);
    expect(prune([[tile("a")], []])).toHaveLength(1);
  });

  it("adds where there is room, else on a new page", () => {
    const n = { id: "n", kind: "date", size: "1x1" } as const;
    expect(at(add([[tile("a", "1x1", 1, 0)]], n, 0, cells).pages)).toEqual({ a: "0:1,0", n: "0:0,0" });
    const full = paginate([[tile("a", "2x2"), tile("b", "2x1"), tile("c"), tile("d"), tile("e")]], cells);
    const next = add(full, { ...n, size: "2x2" }, 0, cells);
    expect(next.page).toBe(1);
    noOverlap(next.pages, 3, 3);
  });
});

describe("editing", () => {
  const cells = { cols: 3, rows: 3 };
  const row = [[tile("a", "1x1", 0, 0), tile("b", "1x1", 1, 0), tile("c", "1x1", 2, 0)]];

  it("puts a tile in an empty place and moves nothing else", () => {
    expect(at(put(row, "a", { page: 0, col: 2, row: 2 }, cells))).toEqual({ a: "0:2,2", b: "0:1,0", c: "0:2,0" });
  });

  it("moves only the tile in the way", () => {
    expect(at(put(row, "a", { page: 0, col: 1, row: 0 }, cells))).toEqual({ a: "0:1,0", b: "0:0,0", c: "0:2,0" });
  });

  it("swaps on a full page", () => {
    const full = paginate([Array.from({ length: 9 }, (_, i) => tile(`t${i}`))], cells);
    expect(at(put(full, "t0", { page: 0, col: 2, row: 2 }, cells))).toEqual({ ...at(full), t0: "0:2,2", t8: "0:0,0" });
  });

  it("goes to a new page", () => {
    expect(at(put(row, "b", { page: 1, col: 0, row: 1 }, cells))).toEqual({ a: "0:0,0", b: "1:0,1", c: "0:2,0" });
  });

  it("resizes in place, and inwards at the edge", () => {
    expect(at(resize(row, "a", "2x2", cells)).a).toBe("0:0,0");
    const out = resize(row, "c", "2x2", cells);
    expect(at(out)).toMatchObject({ c: "0:1,0", a: "0:0,0" });
    noOverlap(out, 3, 3);
  });

  it("steps over the ends of rows and pages", () => {
    const pages = [[tile("a", "1x1", 2, 0), tile("b", "1x1", 2, 2)], []];
    expect(at(step(pages, "a", 1, cells)).a).toBe("0:0,1");
    expect(at(step(pages, "b", 1, cells)).b).toBe("1:0,0");
    expect(at(step([[tile("a", "1x1", 0, 0)]], "a", -1, cells)).a).toBe("0:0,0");
  });

  it("finds the cell under a dragged tile, with a little stickiness", () => {
    const g = gridFor(393, 659, 3);
    const x = (col: number) => g.left + col * (g.cell + GAP) + g.cell / 2;
    const y = (r: number) => g.top + r * (g.cell + GAP) + g.cell / 2;
    expect(cellAt("1x1", x(2), y(3), g)).toEqual({ col: 2, row: 3 });
    expect(cellAt("1x1", x(0.55), y(0), g, { col: 0, row: 0 })).toEqual({ col: 0, row: 0 });
    expect(cellAt("1x1", x(0.7), y(0), g, { col: 0, row: 0 })).toEqual({ col: 1, row: 0 });
    expect(cellAt("2x2", x(9), y(99), g)).toEqual({ col: 1, row: g.rows - 2 });
  });

  it("picks the size the corner is dragged to", () => {
    expect(nearestSize(100, 100, 100)).toBe("1x1");
    expect(nearestSize(180, 110, 100)).toBe("2x1");
    expect(nearestSize(180, 180, 100)).toBe("2x2");
  });
});

describe("turning the device", () => {
  const side = { cols: 8, rows: 4 };
  const upright = { cols: 4, rows: 5 };

  it("puts the lower rows beside the upper ones", () => {
    expect(at(turn(DEFAULT_PAGES, 4, side))).toEqual({ clock: "0:0,0", date: "0:2,0", weather: "0:3,0", music: "0:4,0", volume: "0:6,0" });
    expect(at(turn(DEFAULT_PAGES, 3, { cols: 6, rows: 2 }))).toEqual({ clock: "0:0,0", date: "0:2,0", music: "0:0,1", weather: "0:2,1", volume: "0:3,0" });
  });

  it("cuts through no tile, and keeps one page on one page", () => {
    const page = [tile("a", "2x2", 0, 0), tile("b", "2x2", 2, 1), tile("c", "2x1", 0, 2), tile("d", "2x2", 0, 3), tile("e", "2x1", 2, 4)];
    const out = turn([page], 4, side);
    noOverlap(out, 8, 4);
    expect(at(out)).toEqual({ a: "0:0,0", b: "0:2,1", c: "0:0,2", d: "0:4,0", e: "0:6,1" });
  });

  it("comes back as it was", () => {
    const before = paginate(DEFAULT_PAGES, upright);
    expect(at(turn(turn(before, 4, side), 8, upright))).toEqual(at(before));
  });

  it("finds room for a tile across the middle", () => {
    const out = turn([[tile("a", "2x2", 3, 0), tile("b", "1x1", 0, 0), tile("c", "2x1", 6, 0)]], 8, upright);
    expect(out.flat()).toHaveLength(3);
    noOverlap(out, 4, 5);
  });
});

it("reads stored pages and drops what it doesn't know", () => {
  expect(readPages("x")).toBeNull();
  const placed = tile("p", "2x1", 1, 2);
  const raw = [[{ id: "a", kind: "clock", size: "1x1" }, { id: "b", kind: "radio", size: "1x1" }, placed, placed], null, [{ id: "c", kind: "date", size: "9x9" }]];
  expect(readPages(raw)).toEqual([[tile("a"), placed]]);
  const button: Item = { id: "x", kind: "button", button: "pc-id", size: "1x1", col: 0, row: 0 };
  expect(readPages([[button, { ...button, id: "y", button: undefined }]])).toEqual([[button]]);
  const disk: Item = { id: "d", kind: "disk", options: { drive: "D:" }, size: "1x1", col: 0, row: 0 };
  expect(readPages([[disk, { ...placed, options: { drive: "D:" } }]])).toEqual([[disk, placed]]);
  expect(readPages([])).toEqual([]);
});

it("lays a month out in weeks", () => {
  // December 2026 starts on a Tuesday.
  expect(monthWeeks(2026, 11, 2)[0]).toEqual([null, 1, 2, 3, 4, 5, 6]);
  expect(monthWeeks(2026, 11, 1)[0]).toEqual([null, null, 1, 2, 3, 4, 5]);
  expect(monthWeeks(2026, 11, 2).flat().filter(Boolean)).toHaveLength(31);
});

it("joins lyrics and the music right under them", () => {
  const lyrics: Item = { id: "l", kind: "lyrics", size: "2x2", col: 1, row: 0 };
  const music: Item = { id: "m", kind: "music", size: "2x1", col: 1, row: 2 };
  const both = joins([music, lyrics], 100);
  expect(both.get("l")).toEqual({ part: "top", from: 0, full: 300 + 2 * GAP, plain: false, bare: false });
  expect(both.get("m")).toEqual({ part: "bottom", from: 200 + 2 * GAP, full: 300 + 2 * GAP, plain: false, bare: false });
  expect(joins([{ ...lyrics, options: { background: "theme", cover: false } }, music], 100).get("m")).toMatchObject({ plain: true, bare: true });
  expect(joins([lyrics, { ...music, col: 0 }], 100).size).toBe(0);
  expect(joins([lyrics, { ...music, row: 3 }], 100).size).toBe(0);
  expect(joins([lyrics, { ...music, size: "1x1" }], 100).size).toBe(0);
  expect(joins([{ ...lyrics, options: { join: false } }, music], 100).size).toBe(0);
});
