/**
 * The PC's Deck buttons, kept between launches: without them, tiles would be
 * nameless until the PC answers. Only names, icons and colours; what a button
 * does never leaves the PC.
 */
import type { DeckButton } from "@duri/protocol";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getTopic, setTopic } from "./topics";

const KEY = "duri.deck.buttons";

export const keepButtons = (buttons: DeckButton[]) => {
  AsyncStorage.setItem(KEY, JSON.stringify(buttons)).catch(() => {});
};

export const forgetButtons = () => {
  AsyncStorage.removeItem(KEY).catch(() => {});
};

/** Shows the kept ones, unless the PC was faster. */
export async function restoreButtons() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const buttons = raw ? (JSON.parse(raw) as unknown) : null;
    if (Array.isArray(buttons) && getTopic("deck.buttons") === undefined) setTopic("deck.buttons", buttons);
  } catch {
    // The PC sends them again.
  }
}
