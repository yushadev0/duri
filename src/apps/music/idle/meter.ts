import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useEffect } from "react";

/** Last output peak from `audio://level` (src-tauri/src/apps/meter.rs), 0 – 1. */
let latest = 0;

export const getLevel = () => latest;

/** Keeps the backend's output meter running while `on`. */
export function useAudioMeter(on: boolean) {
  useEffect(() => {
    if (!on) return;
    let alive = true;
    let unlisten: (() => void) | undefined;
    listen<number>("audio://level", (e) => {
      latest = e.payload;
    }).then((f) => (alive ? (unlisten = f) : f()));
    invoke("audio_meter", { on: true }).catch(() => {});
    return () => {
      alive = false;
      unlisten?.();
      latest = 0;
      invoke("audio_meter", { on: false }).catch(() => {});
    };
  }, [on]);
}

// Shared with Duri Mobile.
export { follow, type Envelope } from "../../../../packages/idle/src/meter";
