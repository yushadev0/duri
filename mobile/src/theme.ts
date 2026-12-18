/**
 * Colours by role, from the theme in use (themes.ts, appearance.ts):
 *   useColors()   screens, lists and buttons
 *   useTile()     a Deck tile and everything on it
 *   tileStyles()  a StyleSheet made from a tile's colours
 *   island        white on black in every theme: Idle's Music page, Claude's prompts
 */
import { createContext, useContext } from "react";
import { Platform, PlatformColor, StyleSheet, useColorScheme, type ColorValue, type ImageStyle, type TextStyle, type ViewStyle } from "react-native";
import { useAppearance } from "./appearance";
import { alpha, contrast, hasScenery, ISLAND, lookOf, type Look, type TilePalette } from "./themes";

export { accents, type TilePalette } from "./themes";

export const island = ISLAND;

export interface Colors {
  background: ColorValue;
  surface: ColorValue;
  label: ColorValue;
  secondaryLabel: ColorValue;
  separator: ColorValue;
  fill: ColorValue;
  /** Primary actions, and the text on them. */
  brand: string;
  onBrand: string;
  destructive: ColorValue;
  dark: boolean;
}

function useLook(): Look {
  const { app } = useAppearance();
  return lookOf(app, useColorScheme() === "dark");
}

const made = new WeakMap<Look, Colors>();

export function useColors(): Colors {
  const { app } = useAppearance();
  const look = useLook();
  let colors = made.get(look);
  if (!colors) {
    const { dark, seed } = look;
    const shared = { brand: seed.brand, onBrand: contrast("#ffffff", seed.brand) >= 4.5 ? "#ffffff" : "#000000", dark };
    colors =
      Platform.OS === "ios" && app === "duri"
        ? {
            // The system's own, which also follow Increase Contrast and elevated sheets.
            background: PlatformColor("systemGroupedBackground"),
            surface: PlatformColor("secondarySystemGroupedBackground"),
            label: PlatformColor("label"),
            secondaryLabel: PlatformColor("secondaryLabel"),
            separator: PlatformColor("separator"),
            fill: PlatformColor("tertiarySystemFill"),
            destructive: PlatformColor("systemRed"),
            ...shared,
          }
        : {
            background: seed.page,
            surface: seed.surface,
            label: seed.ink,
            // More of it where it may lie on the scenery.
            secondaryLabel: alpha(seed.ink, hasScenery(app) ? 0.85 : dark ? 0.7 : 0.75),
            separator: alpha(seed.ink, dark ? 0.2 : 0.16),
            fill: alpha(seed.ink, dark ? 0.14 : 0.08),
            destructive: dark ? "#ff6961" : "#c4161c",
            ...shared,
          };
    made.set(look, colors);
  }
  return colors;
}

/** Draws the tiles' parts inside with other colours: Idle uses its own. */
export const TileColors = createContext<TilePalette | null>(null);

export function useTile(): TilePalette {
  const given = useContext(TileColors);
  const { tile } = useLook();
  return given ?? tile;
}

type Styles<T> = { [K in keyof T]: ViewStyle | TextStyle | ImageStyle };

/**
 * `StyleSheet.create` for what is drawn on a tile. Gives a hook; one sheet is
 * made per palette. Pass a palette to the hook to use that instead.
 */
export function tileStyles<T extends Styles<T>>(make: (tile: TilePalette) => T & Styles<T>) {
  const sheets = new WeakMap<TilePalette, T>();
  return (other?: TilePalette): T => {
    const own = useTile();
    const tile = other ?? own;
    let sheet = sheets.get(tile);
    if (!sheet) sheets.set(tile, (sheet = StyleSheet.create(make(tile)) as T));
    return sheet;
  };
}

/** Type scale (points), Apple's defaults for the roles used here. */
export const type = {
  largeTitle: { fontSize: 34, fontWeight: "700" as const },
  title: { fontSize: 22, fontWeight: "700" as const },
  headline: { fontSize: 17, fontWeight: "600" as const },
  body: { fontSize: 17 },
  subhead: { fontSize: 15 },
  footnote: { fontSize: 13 },
};
