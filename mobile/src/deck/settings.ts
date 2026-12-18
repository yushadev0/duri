/** Settings › Deck, and how far the first-launch tour got. Kept on the device. */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

export interface DeckSettings {
  /** The screen stays on while the Deck is open. */
  awake: boolean;
  /** The tour (app/welcome.tsx) was shown. */
  welcomed: boolean;
  /** After the tour, the Deck says once how it is arranged. */
  tip: boolean;
}

const KEY = "duri.deckSettings";
const DEFAULTS: DeckSettings = { awake: true, welcomed: false, tip: false };
let current: DeckSettings & { /** Read from the device. */ ready: boolean } = { ...DEFAULTS, ready: false };
const listeners = new Set<() => void>();

AsyncStorage.getItem(KEY)
  .then((text) => {
    const raw = (text ? JSON.parse(text) : {}) as Record<string, unknown>;
    for (const key of Object.keys(DEFAULTS) as (keyof DeckSettings)[]) {
      const value = raw?.[key];
      if (typeof value === "boolean") current = { ...current, [key]: value };
    }
  })
  .catch(() => {})
  .finally(() => {
    current = { ...current, ready: true };
    listeners.forEach((l) => l());
  });

export function updateDeckSettings(patch: Partial<DeckSettings>) {
  current = { ...current, ...patch };
  listeners.forEach((l) => l());
  const { ready: _, ...saved } = current;
  AsyncStorage.setItem(KEY, JSON.stringify(saved)).catch(() => {});
}

export function useDeckSettings() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
