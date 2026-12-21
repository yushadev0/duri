import { invoke } from "@tauri-apps/api/core";
import { createStore, useStore } from "./store";

/**
 * Running as the Microsoft Store package (src-tauri/src/package.rs): the
 * Store updates Duri and the tools it ships with.
 */
export const packaged: Promise<boolean> = invoke<boolean>("app_packaged").catch(
  () => false,
);

const store = createStore(false);
void packaged.then((p) => store.set(p));

export function usePackaged(): boolean {
  return useStore(store);
}
