/**
 * The Deck's buttons, made in Duri's Settings on the PC. The phone gets a
 * button's looks and sends back its id; what it does stays on the PC
 * (src-tauri/src/remote/deck.rs). Both sides draw the same icons and colours.
 */

/** Lucide names, in the order Settings offers them. */
export const DECK_ICONS = [
  "AppWindow",
  "Globe",
  "Folder",
  "File",
  "Link",
  "Terminal",
  "Code",
  "Gamepad2",
  "Keyboard",
  "Mouse",
  "Type",
  "Copy",
  "ClipboardPaste",
  "Save",
  "Undo2",
  "Redo2",
  "Scissors",
  "Search",
  "Camera",
  "Video",
  "Mic",
  "MicOff",
  "Headphones",
  "Music",
  "Play",
  "SkipForward",
  "SkipBack",
  "Square",
  "Volume2",
  "Volume1",
  "VolumeX",
  "Monitor",
  "Maximize",
  "Lock",
  "Power",
  "Mail",
  "MessageCircle",
  "Phone",
  "Calendar",
  "Star",
  "Heart",
  "Zap",
  "Settings",
  "House",
] as const;
export type DeckIcon = (typeof DECK_ICONS)[number];

/** Duri's identity colours, all at least 4.5:1 as an icon on the tile's black. */
export const DECK_COLORS = {
  white: "#ffffff",
  red: "#ff453a",
  orange: "#ff9f0a",
  yellow: "#ffd60a",
  green: "#30d158",
  mint: "#5ee0c0",
  cyan: "#40c8e0",
  blue: "#5e9eff",
  indigo: "#7d7aff",
  purple: "#bf5af2",
} as const;
export type DeckColor = keyof typeof DECK_COLORS;

/** What the phone knows of a button. Mirrors `Face` in deck.rs. */
export interface DeckButton {
  id: string;
  name: string;
  /** A `DeckIcon`, or "app" when `image` is the app's own icon. */
  icon: string;
  color: string;
  /** PNG data URL. */
  image: string | null;
  /** Several steps: it may take a while, and a second press stops it. */
  macro?: boolean;
  /** How long a macro's waits are together: about as long as it takes. */
  waitMs?: number;
}

/** The icon to draw; an unknown name (a newer Duri) gets the plain one. */
export const deckIcon = (name: string): DeckIcon => ((DECK_ICONS as readonly string[]).includes(name) ? (name as DeckIcon) : "AppWindow");

export const deckColor = (name: string): string => DECK_COLORS[name as DeckColor] ?? DECK_COLORS.white;
