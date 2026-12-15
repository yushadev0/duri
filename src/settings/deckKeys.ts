/**
 * Key combinations for Deck buttons: modifiers, then at most one key by its
 * place (a `KeyboardEvent.code`), as "Ctrl+Shift+KeyM". The backend holds the
 * same list (src-tauri/src/remote/deck.rs › scan_key).
 */
export const MODIFIERS = ["Ctrl", "Alt", "Shift", "Super"] as const;
export type Modifier = (typeof MODIFIERS)[number];

const range = (n: number, from: number, make: (i: number) => string) => Array.from({ length: n }, (_, i) => make(i + from));

export const KEY_GROUPS: { id: string; keys: string[] }[] = [
  { id: "letters", keys: range(26, 65, (c) => `Key${String.fromCharCode(c)}`) },
  { id: "digits", keys: range(10, 0, (d) => `Digit${d}`) },
  { id: "function", keys: range(24, 1, (n) => `F${n}`) },
  {
    id: "editing",
    keys: ["Enter", "Space", "Tab", "Escape", "Backspace", "Delete", "Insert", "PrintScreen", "ContextMenu", "CapsLock", "ScrollLock"],
  },
  { id: "moving", keys: ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown"] },
  {
    id: "symbols",
    keys: ["Minus", "Equal", "BracketLeft", "BracketRight", "Backslash", "Semicolon", "Quote", "Backquote", "Comma", "Period", "Slash", "IntlBackslash"],
  },
  {
    id: "numpad",
    keys: [...range(10, 0, (d) => `Numpad${d}`), "NumpadAdd", "NumpadSubtract", "NumpadMultiply", "NumpadDivide", "NumpadDecimal", "NumpadEnter"],
  },
];
const KEYS = new Set(KEY_GROUPS.flatMap((g) => g.keys));

export function splitKeys(value: string): { modifiers: Modifier[]; key: string } {
  const parts = value.split("+").filter(Boolean);
  const isModifier = (p: string): p is Modifier => (MODIFIERS as readonly string[]).includes(p);
  return { modifiers: parts.filter(isModifier), key: parts.find((p) => !isModifier(p)) ?? "" };
}

/** In the usual order, whatever order they were picked in. */
export const joinKeys = (modifiers: Modifier[], key: string) => [...MODIFIERS.filter((m) => modifiers.includes(m)), ...(key ? [key] : [])].join("+");

/** The combination pressed, or null while only modifiers are held or for a key the backend doesn't know. */
export function keysFromEvent(e: { code: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }): string | null {
  if (!KEYS.has(e.code)) return null;
  const held: Modifier[] = [];
  if (e.ctrlKey) held.push("Ctrl");
  if (e.altKey) held.push("Alt");
  if (e.shiftKey) held.push("Shift");
  if (e.metaKey) held.push("Super");
  return joinKeys(held, e.code);
}
