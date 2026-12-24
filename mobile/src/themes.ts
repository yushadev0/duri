/**
 * The themes, as plain data and functions (no React). A theme is a few seed
 * colours; every other shade is worked out from them, so adding one is a few
 * lines here and its name in the i18n files. themes.test.ts checks that text
 * can be read in all of them.
 */

/** What a theme is made of, in light or in dark. All "#rrggbb". */
export interface Seed {
  /** Behind everything. */
  page: string;
  /** Lists and sheets. */
  surface: string;
  /** The Deck's tiles. */
  tile: string;
  /** Text: near black or white. */
  ink: string;
  /** Primary actions. */
  brand: string;
}

/** A soft ellipse of light. Places and sizes are parts of the screen's width and height. */
export interface Glow {
  color: string;
  x: number;
  y: number;
  rx: number;
  ry: number;
  opacity: number;
  /** Degrees. */
  turn?: number;
}

/** What is painted behind the tiles in a moving theme (Scenery.tsx). */
export interface Scene {
  /** From the top to the bottom. */
  sky: string[];
  glows: Glow[];
  detail: "stars" | "spikes" | "bubbles" | "sun";
}

export type ThemeGroup = "plain" | "pastel" | "moving";

interface ThemeDef {
  group: ThemeGroup;
  /** Missing when it is always dark. */
  light?: Seed;
  dark: Seed;
  scene?: Scene;
}

const DEFS = {
  duri: {
    group: "plain",
    light: { page: "#f2f2f7", surface: "#ffffff", tile: "#ffffff", ink: "#000000", brand: "#4e7a0e" },
    dark: { page: "#000000", surface: "#1c1c1e", tile: "#1c1c1e", ink: "#ffffff", brand: "#a8c93a" },
  },
  graphite: {
    group: "plain",
    light: { page: "#dfe1e5", surface: "#f7f8f9", tile: "#f7f8f9", ink: "#1d2025", brand: "#475062" },
    dark: { page: "#17191c", surface: "#25282d", tile: "#25282d", ink: "#ffffff", brand: "#bcc6d8" },
  },
  midnight: {
    group: "plain",
    light: { page: "#d6def3", surface: "#f7f9ff", tile: "#f7f9ff", ink: "#131c38", brand: "#2f51b5" },
    dark: { page: "#0a1024", surface: "#172040", tile: "#172040", ink: "#ffffff", brand: "#93b2ff" },
  },
  forest: {
    group: "plain",
    light: { page: "#d3e4d6", surface: "#f5fbf5", tile: "#f5fbf5", ink: "#12271a", brand: "#256b3d" },
    dark: { page: "#0a1810", surface: "#152b1e", tile: "#152b1e", ink: "#ffffff", brand: "#7fd39a" },
  },
  burgundy: {
    group: "plain",
    light: { page: "#efd8dd", surface: "#fff8f9", tile: "#fff8f9", ink: "#36101b", brand: "#96213f" },
    dark: { page: "#1d090f", surface: "#36141f", tile: "#36141f", ink: "#ffffff", brand: "#ff9db2" },
  },
  lavender: {
    group: "pastel",
    light: { page: "#ddd1fa", surface: "#faf7ff", tile: "#faf7ff", ink: "#2b2044", brand: "#6444b8" },
    dark: { page: "#17131f", surface: "#272135", tile: "#272135", ink: "#ffffff", brand: "#cbb8fb" },
  },
  mint: {
    group: "pastel",
    light: { page: "#c5ede0", surface: "#f5fdfa", tile: "#f5fdfa", ink: "#10312a", brand: "#13705a" },
    dark: { page: "#0f1a17", surface: "#1b2e29", tile: "#1b2e29", ink: "#ffffff", brand: "#a2ecd6" },
  },
  peach: {
    group: "pastel",
    light: { page: "#ffd9c2", surface: "#fff9f5", tile: "#fff9f5", ink: "#40200f", brand: "#a4471a" },
    dark: { page: "#1e1410", surface: "#33241d", tile: "#33241d", ink: "#ffffff", brand: "#ffc4a3" },
  },
  rose: {
    group: "pastel",
    light: { page: "#fbd0de", surface: "#fff7fa", tile: "#fff7fa", ink: "#411426", brand: "#ab2c5d" },
    dark: { page: "#1e1117", surface: "#341f29", tile: "#341f29", ink: "#ffffff", brand: "#ffb8d1" },
  },
  sky: {
    group: "pastel",
    light: { page: "#c6e3fb", surface: "#f6fbff", tile: "#f6fbff", ink: "#0f2c44", brand: "#15629f" },
    dark: { page: "#0f171e", surface: "#1c2a36", tile: "#1c2a36", ink: "#ffffff", brand: "#abd8ff" },
  },
  vanilla: {
    group: "pastel",
    light: { page: "#f8e8b5", surface: "#fffdf5", tile: "#fffdf5", ink: "#382b0a", brand: "#7c5a00" },
    dark: { page: "#1a1710", surface: "#2d291d", tile: "#2d291d", ink: "#ffffff", brand: "#f3dc94" },
  },
  durian: {
    group: "moving",
    dark: { page: "#141c08", surface: "#242f12", tile: "#17200a", ink: "#ffffff", brand: "#f0d24a" },
    scene: {
      sky: ["#41561a", "#26350f", "#121a07"],
      detail: "spikes",
      glows: [
        { color: "#f0cf45", x: 0.85, y: 0.08, rx: 0.75, ry: 0.32, opacity: 0.5 },
        { color: "#9dbf33", x: 0.05, y: 0.55, rx: 0.7, ry: 0.35, opacity: 0.38 },
        { color: "#e0a92c", x: 0.75, y: 1, rx: 0.8, ry: 0.28, opacity: 0.35 },
      ],
    },
  },
  nebula: {
    group: "moving",
    dark: { page: "#120a22", surface: "#231638", tile: "#150c28", ink: "#ffffff", brand: "#f09cf0" },
    scene: {
      sky: ["#1b0f3a", "#150a2c", "#0a0618"],
      detail: "stars",
      glows: [
        { color: "#c13fd6", x: 0.8, y: 0.18, rx: 0.75, ry: 0.3, opacity: 0.6, turn: -24 },
        { color: "#5b49f0", x: 0.1, y: 0.45, rx: 0.75, ry: 0.32, opacity: 0.6, turn: 18 },
        { color: "#ff5f9e", x: 0.7, y: 0.85, rx: 0.65, ry: 0.24, opacity: 0.45, turn: -16 },
      ],
    },
  },
  aurora: {
    group: "moving",
    dark: { page: "#061619", surface: "#10292d", tile: "#081a1e", ink: "#ffffff", brand: "#79f0c6" },
    scene: {
      sky: ["#06131f", "#07232b", "#04100f"],
      detail: "stars",
      glows: [
        { color: "#2fe6a0", x: 0.3, y: 0.2, rx: 1, ry: 0.13, opacity: 0.62, turn: -22 },
        { color: "#25b7d6", x: 0.75, y: 0.4, rx: 0.95, ry: 0.14, opacity: 0.5, turn: -30 },
        { color: "#7d5cf0", x: 0.35, y: 0.68, rx: 0.9, ry: 0.16, opacity: 0.4, turn: -18 },
      ],
    },
  },
  ocean: {
    group: "moving",
    dark: { page: "#041226", surface: "#0e2542", tile: "#06182f", ink: "#ffffff", brand: "#76d3ff" },
    scene: {
      sky: ["#0c4a77", "#07294f", "#030d20"],
      detail: "bubbles",
      glows: [
        { color: "#35b6e6", x: 0.5, y: -0.02, rx: 0.9, ry: 0.28, opacity: 0.6 },
        { color: "#1377c4", x: 0.05, y: 0.5, rx: 0.7, ry: 0.3, opacity: 0.42 },
        { color: "#17a59b", x: 0.95, y: 0.75, rx: 0.6, ry: 0.26, opacity: 0.35 },
      ],
    },
  },
  sunset: {
    group: "moving",
    dark: { page: "#1d0d1f", surface: "#351a35", tile: "#210e24", ink: "#ffffff", brand: "#ffb27a" },
    scene: {
      sky: ["#2f1b54", "#70284f", "#963a2c", "#2a0f25"],
      detail: "sun",
      glows: [
        { color: "#f08a45", x: 0.5, y: 0.6, rx: 0.9, ry: 0.22, opacity: 0.5 },
        { color: "#e2467f", x: 0.1, y: 0.35, rx: 0.8, ry: 0.22, opacity: 0.45 },
        { color: "#6a3fc0", x: 0.9, y: 0.08, rx: 0.8, ry: 0.25, opacity: 0.5 },
      ],
    },
  },
  /** The person's own picture, darkened behind the tiles. */
  photo: {
    group: "moving",
    dark: { page: "#101012", surface: "#1f1f22", tile: "#101012", ink: "#ffffff", brand: "#ffffff" },
  },
} satisfies Record<string, ThemeDef>;

export type ThemeId = keyof typeof DEFS;
export const THEME_DEFS: Record<ThemeId, ThemeDef> = DEFS;
export const THEME_IDS = Object.keys(DEFS) as ThemeId[];
export const THEME_GROUPS: ThemeGroup[] = ["plain", "pastel", "moving"];
export const isThemeId = (v: unknown): v is ThemeId => typeof v === "string" && v in DEFS;
export const alwaysDark = (id: ThemeId) => !THEME_DEFS[id].light;
/** Themes with something behind the tiles, which then let a little of it through. */
export const hasScenery = (id: ThemeId) => !!THEME_DEFS[id].scene || id === "photo";

/** How much black lies over the person's photo: white text on a white photo is still 5.3:1. */
export const PHOTO_DIM = 0.58;
const TILE_OPACITY = 0.8;

// ---- Colours as numbers ----

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const hex = (c: Rgb) => `#${c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, "0")).join("")}`;
/** `share` of `b` in `a`. */
export function mix(a: string, b: string, share: number) {
  const [x, y] = [rgb(a), rgb(b)];
  return hex(x.map((v, i) => v + (y[i] - v) * share) as Rgb);
}
export const alpha = (color: string, opacity: number) => `rgba(${rgb(color).join(",")},${opacity})`;

function luminance(color: string) {
  const [r, g, b] = rgb(color).map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
/** WCAG's contrast ratio, 1 to 21. */
export function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** `color`, made darker or lighter only as far as it takes to read it on `on`. */
export function readable(color: string, on: string, min = 4.5) {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return color;
  const to = luminance(on) > 0.18 ? "#000000" : "#ffffff";
  for (let share = 0; share < 1; share += 0.04) {
    const c = mix(color, to, share);
    if (contrast(c, on) >= min) return c;
  }
  return to;
}

// ---- The shades a screen uses ----

/** Duri's identity colours, one per app, as on the desktop island. */
export const accents = {
  music: "#fa2d48",
  timer: "#ff9f0a",
  go: "#30d158",
  stop: "#ff453a",
  sessions: "#bf5af2",
  claude: "#e8875f",
  gemini: "#8ab4f8",
  clipboard: "#5e9eff",
  notes: "#ffd60a",
  convert: "#7d7aff",
  video: "#5ee0c0",
  files: "#b5e655",
} as const;

/** What a tile and everything on it is drawn with. */
export interface TilePalette {
  dark: boolean;
  /** The tile itself; lets a little of the scenery through where there is one. */
  bg: string;
  /** The same without transparency: for what lies over other tiles, and under text of the tile's own colour. */
  solid: string;
  fg: string;
  fg2: string;
  /** Not for text. */
  fg3: string;
  fill: string;
  /** How far a slider is. */
  level: string;
  /** Behind a missing cover, a clock's face. */
  well: string;
  accents: Record<keyof typeof accents, string>;
  /** Any colour (a button's, a cover's), readable on the tile. White is the tile's own text colour. */
  tint(color: string): string;
  /** The same for icons, rings and bars, which need less (3:1) and so keep more of the colour. */
  paint(color: string): string;
}

function palette(seed: Pick<Seed, "tile" | "ink"> & { level?: string }, dark: boolean, clear = false): TilePalette {
  const { tile, ink } = seed;
  const known = new Map<string, string>();
  const fit = (min: number) => (color: string) => {
    if (color.toLowerCase() === "#ffffff") return ink;
    const key = color + min;
    let c = known.get(key);
    if (!c) known.set(key, (c = readable(color, tile, min)));
    return c;
  };
  const tint = fit(4.5);
  return {
    dark,
    bg: clear ? alpha(tile, TILE_OPACITY) : tile,
    solid: tile,
    fg: ink,
    fg2: alpha(ink, dark ? 0.66 : 0.7),
    fg3: alpha(ink, 0.45),
    fill: alpha(ink, dark ? 0.12 : 0.1),
    level: seed.level ?? ink,
    well: mix(tile, ink, dark ? 0.08 : 0.05),
    accents: Object.fromEntries(Object.entries(accents).map(([k, v]) => [k, tint(v)])) as TilePalette["accents"],
    tint,
    paint: fit(3),
  };
}

export interface Look {
  dark: boolean;
  seed: Seed;
  tile: TilePalette;
}

const looks = new Map<string, Look>();

/** A theme in light or dark; one that is always dark ignores the second. */
export function lookOf(id: ThemeId, wantsDark: boolean): Look {
  const def = THEME_DEFS[id];
  const dark = wantsDark || !def.light;
  const key = `${id}${dark}`;
  let look = looks.get(key);
  if (!look) {
    const seed = dark ? def.dark : def.light!;
    looks.set(key, (look = { dark, seed, tile: palette(id === "duri" ? seed : { ...seed, level: seed.brand }, dark, hasScenery(id)) }));
  }
  return look;
}

/** The island itself: white on black, whatever the theme. */
export const ISLAND: TilePalette = palette({ tile: "#000000", ink: "#ffffff" }, true);

const idles = new Map<ThemeId, TilePalette>();

/** Idle in a theme: always dark, darker than the Deck, its clock a light shade of the theme. */
export function idleLook(id: ThemeId): TilePalette {
  if (id === "duri") return ISLAND;
  let look = idles.get(id);
  if (!look) {
    const { page, brand } = THEME_DEFS[id].dark;
    idles.set(id, (look = palette({ tile: mix(page, "#000000", 0.55), ink: mix("#ffffff", brand, 0.4) }, true)));
  }
  return look;
}
