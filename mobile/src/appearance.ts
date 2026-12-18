/**
 * Settings › Appearance: the theme of the app and of Idle (themes.ts), and
 * whether the app follows the system's light and dark. Kept on the device.
 * Idle is dark in every theme.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { File, Paths } from "expo-file-system";
import { launchImageLibraryAsync } from "expo-image-picker";
import { useSyncExternalStore } from "react";
import { Appearance } from "react-native";
import { alwaysDark, isThemeId, type ThemeId } from "./themes";

export type Mode = "system" | "light" | "dark";
export const MODES: Mode[] = ["system", "light", "dark"];

/** The two that can look different. */
export type Place = "app" | "idle";

export interface AppearanceState {
  mode: Mode;
  app: ThemeId;
  idle: ThemeId | "same";
  /** The photo behind each, as a file name: on iOS the folder it is in moves with every update. */
  photos: Partial<Record<Place, string>>;
}

const MODE_KEY = "duri.theme";
const KEY = "duri.themes";
let state: AppearanceState = { mode: "system", app: "duri", idle: "same", photos: {} };
const listeners = new Set<() => void>();

function set(patch: Partial<AppearanceState>) {
  state = { ...state, ...patch };
  // A theme that is always dark takes the system's parts with it: alerts, the keyboard, the status bar.
  const scheme = alwaysDark(state.app) ? "dark" : state.mode;
  Appearance.setColorScheme(scheme === "system" ? "unspecified" : scheme);
  listeners.forEach((l) => l());
}

function save() {
  const { mode, ...themes } = state;
  AsyncStorage.multiSet([
    [MODE_KEY, mode],
    [KEY, JSON.stringify(themes)],
  ]).catch(() => {});
}

const record = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;

AsyncStorage.multiGet([MODE_KEY, KEY])
  .then(([[, mode], [, text]]) => {
    const raw = record(text ? JSON.parse(text) : null);
    const photos = record(raw.photos);
    const photo = (place: Place) => (typeof photos[place] === "string" ? { [place]: photos[place] } : {});
    const next: AppearanceState = {
      mode: MODES.find((m) => m === mode) ?? "system",
      app: isThemeId(raw.app) ? raw.app : "duri",
      idle: isThemeId(raw.idle) ? raw.idle : "same",
      photos: { ...photo("app"), ...photo("idle") },
    };
    if (next.mode !== "system" || text) set(next);
  })
  .catch(() => {});

export function setMode(mode: Mode) {
  set({ mode });
  save();
}

export function setPlace(place: Place, theme: ThemeId | "same") {
  if (place === "idle") set({ idle: theme });
  else if (theme !== "same") set({ app: theme });
  save();
}

const fileOf = (name: string) => new File(Paths.document, name);

/** The photo behind the app or Idle, when that is its theme. */
export function photoUri({ app, idle, photos }: AppearanceState, place: Place): string | null {
  const from = place === "idle" && idle === "same" ? "app" : place;
  const name = photos[from];
  return (from === "idle" ? idle : app) === "photo" && name ? fileOf(name).uri : null;
}

/**
 * Lets the person pick a photo, through the system's picker, which shows the
 * app only the one chosen. Keeps a copy of it. False when they chose none.
 */
export async function choosePhoto(place: Place): Promise<boolean> {
  const picked = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.85 });
  const from = picked.canceled ? null : picked.assets[0];
  if (!from) return false;
  // A new name each time, or the old picture would come from the image cache.
  const name = `background-${place}-${Date.now()}.jpg`;
  await new File(from.uri).copy(fileOf(name));
  const old = state.photos[place];
  set({ photos: { ...state.photos, [place]: name }, [place]: "photo" });
  save();
  try {
    if (old) fileOf(old).delete();
  } catch {
    // Already gone.
  }
  return true;
}

export function useAppearance(): AppearanceState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
