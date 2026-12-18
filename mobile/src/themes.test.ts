import { describe, expect, it } from "vitest";
import en from "./i18n/en.json";
import tr from "./i18n/tr.json";
import { accents, alwaysDark, contrast, hasScenery, idleLook, lookOf, mix, PHOTO_DIM, readable, THEME_DEFS, THEME_IDS } from "./themes";

/** `rgba(r,g,b,a)` or "#rrggbb" as it looks on `under`. */
function on(color: string, under: string) {
  const m = /^rgba\((\d+),(\d+),(\d+),([\d.]+)\)$/.exec(color);
  if (!m) return color;
  const solid = `#${m.slice(1, 4).map((v) => Number(v).toString(16).padStart(2, "0")).join("")}`;
  return mix(under, solid, Number(m[4]));
}

const all = THEME_IDS.flatMap((id) => (alwaysDark(id) ? [true] : [false, true]).map((dark) => ({ id, dark, name: `${id} ${dark ? "dark" : "light"}` })));

/** The brightest a tile can have behind it. */
function behind(id: (typeof THEME_IDS)[number], page: string) {
  if (id === "photo") return [mix("#ffffff", "#000000", PHOTO_DIM), "#000000"];
  const scene = THEME_DEFS[id].scene;
  if (!scene) return [page];
  return scene.sky.flatMap((sky) => [sky, ...scene.glows.map((g) => mix(sky, g.color, g.opacity))]);
}

describe("themes", () => {
  it.each(all)("$name: text on tiles", ({ id, dark }) => {
    const { seed, tile } = lookOf(id, dark);
    for (const under of behind(id, seed.page)) {
      const bg = on(tile.bg, under);
      expect(contrast(tile.fg, bg)).toBeGreaterThan(7);
      expect(contrast(on(tile.fg2, bg), bg)).toBeGreaterThan(4.5);
      // Over the scenery an accent may lose a little; it is then an icon or bold (3:1).
      for (const c of Object.values(tile.accents)) expect(contrast(c, bg)).toBeGreaterThan(hasScenery(id) ? 3 : 4.49);
    }
  });

  it.each(all)("$name: text on pages and lists", ({ id, dark }) => {
    const { seed } = lookOf(id, dark);
    for (const bg of [seed.page, seed.surface]) {
      expect(contrast(seed.ink, bg)).toBeGreaterThan(7);
      expect(contrast(mix(bg, seed.ink, dark ? 0.7 : 0.75), bg)).toBeGreaterThan(4.5);
      expect(contrast(seed.brand, bg)).toBeGreaterThan(4.5);
    }
    // The Deck's title (34 pt) right on the scenery.
    for (const bg of behind(id, seed.page)) expect(contrast(seed.ink, bg)).toBeGreaterThan(3);
  });

  it("keeps Idle dark and readable", () => {
    for (const id of THEME_IDS) {
      const look = idleLook(id);
      expect(contrast(look.solid, "#000000")).toBeLessThan(1.25);
      expect(contrast(look.fg, look.solid)).toBeGreaterThan(7);
      expect(contrast(on(look.fg2, look.solid), look.solid)).toBeGreaterThan(4.5);
    }
  });

  it("changes a colour only when it has to", () => {
    expect(readable(accents.timer, "#000000")).toBe(accents.timer);
    expect(contrast(readable(accents.notes, "#ffffff"), "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(lookOf("duri", false).tile.tint("#FFFFFF")).toBe("#000000");
    expect(readable("rgba(0,0,0,0.5)", "#ffffff")).toBe("rgba(0,0,0,0.5)");
  });

  it("has every name in both languages", () => {
    for (const strings of [en, tr]) for (const id of THEME_IDS) expect(strings.themes.names[id]).toBeTruthy();
  });
});
