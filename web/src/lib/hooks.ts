import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

export function useMedia(query: string) {
  const subscribe = useCallback(
    (cb: () => void) => {
      const m = matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => matchMedia(query).matches,
    () => false,
  );
}

/** The time, once a second. Null in the page's HTML, where there is no "now". */
export function useNow() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  return now;
}

const locale = (lang: string) => (lang === "tr" ? "tr-TR" : "en-GB");
export const clock = (d: Date | null, lang: string) => (d ? d.toLocaleTimeString(locale(lang), { hour: "2-digit", minute: "2-digit" }) : "10:09");
export const date = (d: Date | null, lang: string, options: Intl.DateTimeFormatOptions) => (d ? d.toLocaleDateString(locale(lang), options) : "");
export const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Whether the element is on the screen, so nothing runs where nobody sees it. */
export function useOnScreen<T extends Element>() {
  const ref = useRef<T>(null);
  const [on, setOn] = useState(false);
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => setOn(e.isIntersecting));
    if (ref.current) o.observe(ref.current);
    return () => o.disconnect();
  }, []);
  return [ref, on] as const;
}
