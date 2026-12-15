import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { joinKeys, KEY_GROUPS, keysFromEvent, MODIFIERS, splitKeys } from "./deckKeys";

const press = (code: string, held: Partial<Record<"ctrlKey" | "altKey" | "shiftKey" | "metaKey", boolean>> = {}) =>
  keysFromEvent({ code, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...held });

describe("deck keys", () => {
  it("records combinations and single keys", () => {
    expect(press("KeyM", { ctrlKey: true, shiftKey: true })).toBe("Ctrl+Shift+KeyM");
    expect(press("F13")).toBe("F13");
    expect(press("ControlLeft", { ctrlKey: true })).toBeNull();
    expect(press("BrowserBack")).toBeNull();
  });

  it("splits and joins, in the usual order", () => {
    expect(splitKeys("Ctrl+Alt+KeyA")).toEqual({ modifiers: ["Ctrl", "Alt"], key: "KeyA" });
    expect(splitKeys("")).toEqual({ modifiers: [], key: "" });
    expect(joinKeys(["Super", "Ctrl"], "KeyD")).toBe("Ctrl+Super+KeyD");
    expect(joinKeys(["Super"], "")).toBe("Super");
  });

  it("offers only keys the backend can press", () => {
    const rust = readFileSync("src-tauri/src/remote/deck.rs", "utf8");
    const patterns = /^(Key[A-Z]|Digit[0-9]|Numpad[0-9]|F([1-9]|1[0-9]|2[0-4]))$/;
    for (const k of [...MODIFIERS, ...KEY_GROUPS.flatMap((g) => g.keys)]) expect(patterns.test(k) || rust.includes(`"${k}" => (`), k).toBe(true);
  });
});
