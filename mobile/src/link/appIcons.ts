/** The icons of the apps in the PC's mixer, asked for once each and kept while the app runs. */
import { useEffect, useState } from "react";
import { useLink } from "./LinkProvider";

const icons = new Map<string, string | null>();
const asked = new Map<string, Promise<string | null>>();

/** A PNG data URL; null while it loads, and for an app without one. */
export function useAppIcon(id: string): string | null {
  const { call, status } = useLink();
  const live = status.state === "connected";
  const [, loaded] = useState(0);
  useEffect(() => {
    if (!live || !id || id === "system" || icons.has(id)) return;
    let shown = true;
    let request = asked.get(id);
    if (!request) {
      request = call("audio.icon", { id }).finally(() => asked.delete(id));
      asked.set(id, request);
    }
    request
      .then((icon) => {
        icons.set(id, icon);
        if (shown) loaded((n) => n + 1);
      })
      // Asked again on the next connection.
      .catch(() => {});
    return () => {
      shown = false;
    };
  }, [id, live, call]);
  return icons.get(id) ?? null;
}
