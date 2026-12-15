/**
 * Colours by role. iOS uses the system's semantic colours (they follow light,
 * dark, Increase Contrast and elevated sheets by themselves); Android gets the
 * same roles as values. Identity colours are Duri's (src/design/tokens.css).
 */
import { Platform, PlatformColor, useColorScheme, type ColorValue } from "react-native";

/** One bold colour per app, as on the desktop island. */
export const accents = {
  music: "#fa2d48",
  timer: "#ff9f0a",
  go: "#30d158",
  stop: "#ff453a",
  sessions: "#bf5af2",
  claude: "#e8875f",
  clipboard: "#5e9eff",
  notes: "#ffd60a",
  convert: "#7d7aff",
  video: "#5ee0c0",
} as const;

/** The island: black in every appearance. */
export const island = {
  bg: "#000000",
  fg: "#ffffff",
  fg2: "rgba(255,255,255,0.62)",
  fg3: "rgba(255,255,255,0.45)",
  fill: "rgba(255,255,255,0.12)",
} as const;

export interface Colors {
  background: ColorValue;
  surface: ColorValue;
  label: ColorValue;
  secondaryLabel: ColorValue;
  separator: ColorValue;
  fill: ColorValue;
  /** Primary actions: durian rind green. White text on light (5.1:1), black on dark (11.1:1); as text on the grouped background 4.6:1 and 9.0:1. */
  brand: string;
  onBrand: string;
  destructive: ColorValue;
  dark: boolean;
}

const android = {
  light: {
    background: "#f2f2f7",
    surface: "#ffffff",
    label: "#000000",
    secondaryLabel: "rgba(60,60,67,0.75)",
    separator: "rgba(60,60,67,0.29)",
    fill: "rgba(118,118,128,0.12)",
    destructive: "#ff3b30",
  },
  dark: {
    background: "#000000",
    surface: "#1c1c1e",
    label: "#ffffff",
    secondaryLabel: "rgba(235,235,245,0.7)",
    separator: "rgba(84,84,88,0.65)",
    fill: "rgba(118,118,128,0.24)",
    destructive: "#ff453a",
  },
};

export function useColors(): Colors {
  const dark = useColorScheme() === "dark";
  const brand = dark ? { brand: "#a8c93a", onBrand: "#000000" } : { brand: "#4e7a0e", onBrand: "#ffffff" };
  if (Platform.OS === "ios") {
    return {
      background: PlatformColor("systemGroupedBackground"),
      surface: PlatformColor("secondarySystemGroupedBackground"),
      label: PlatformColor("label"),
      secondaryLabel: PlatformColor("secondaryLabel"),
      separator: PlatformColor("separator"),
      fill: PlatformColor("tertiarySystemFill"),
      destructive: PlatformColor("systemRed"),
      ...brand,
      dark,
    };
  }
  return { ...(dark ? android.dark : android.light), ...brand, dark };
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
