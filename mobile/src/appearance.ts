/**
 * Settings › Appearance: follow the system, or always light or dark. Kept on
 * the device. Idle doesn't follow it: it is always dark.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";
import { Appearance } from "react-native";

export type Theme = "system" | "light" | "dark";
export const THEMES: Theme[] = ["system", "light", "dark"];

const KEY = "duri.theme";
let current: Theme = "system";
const listeners = new Set<() => void>();

function apply(theme: Theme) {
  current = theme;
  Appearance.setColorScheme(theme === "system" ? "unspecified" : theme);
  listeners.forEach((l) => l());
}

AsyncStorage.getItem(KEY)
  .then((saved) => {
    if (saved !== "system" && (THEMES as (string | null)[]).includes(saved)) apply(saved as Theme);
  })
  .catch(() => {});

export function setTheme(theme: Theme) {
  apply(theme);
  AsyncStorage.setItem(KEY, theme).catch(() => {});
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
