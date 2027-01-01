/** Sizes and speeds, counted by 1024 as Windows does, short enough for a tile. */
const UNITS = ["B", "KB", "MB", "GB", "TB"];

/** "850 KB", "1.2 MB", "476 GB": at most three digits and one decimal. */
export function bytes(value: number, language: string, smallest: "B" | "KB" = "B"): string {
  let n = Number.isFinite(value) ? Math.max(0, value) : 0;
  let unit = 0;
  while (unit < UNITS.indexOf(smallest) || (n >= 999.5 && unit < UNITS.length - 1)) {
    n /= 1024;
    unit++;
  }
  const digits = unit >= 2 && n < 99.95 ? 1 : 0;
  return `${new Intl.NumberFormat(language, { maximumFractionDigits: digits }).format(n)} ${UNITS[unit]}`;
}

/** "0 KB/s", "1.2 MB/s": never plain bytes, which would only flicker. */
export const rate = (value: number, language: string) => `${bytes(value, language, "KB")}/s`;

/**
 * The line of a graph as an SVG path, newest at the right edge. With fewer
 * than `length` values the left stays empty. Null when there is no line yet.
 */
export function graphPath(values: number[], max: number, width: number, height: number, length: number): { line: string; area: string } | null {
  if (values.length < 2 || max <= 0) return null;
  const step = width / (length - 1);
  const x = (i: number) => width - (values.length - 1 - i) * step;
  const y = (v: number) => height - Math.min(1, Math.max(0, v / max)) * height;
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  return { line, area: `${line}L${width.toFixed(1)} ${height}L${x(0).toFixed(1)} ${height}Z` };
}

/** "Speakers (Realtek(R) Audio)": Windows' name for an output, as what it is and the device. */
export function splitOutput(text: string): { name: string; device: string } {
  const at = text.indexOf(" (");
  return at > 0 && text.endsWith(")") ? { name: text.slice(0, at), device: text.slice(at + 2, -1) } : { name: text, device: "" };
}

/** How long, in the one unit a tile has room for: 42 seconds, 12 minutes, 3 hours. */
export function elapsed(ms: number): { unit: "seconds" | "minutes" | "hours"; count: number } {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return { unit: "seconds", count: s };
  if (s < 3600) return { unit: "minutes", count: Math.floor(s / 60) };
  return { unit: "hours", count: Math.floor(s / 3600) };
}

/** "4:59", "1:00:00"; with tenths, "0:05.3", for a stopwatch. A timer's seconds round up, so it reads 0:00 only at the end. */
export function clockText(ms: number, tenths = false): string {
  const t = Math.max(0, ms);
  const whole = tenths ? Math.floor(t / 1000) : Math.ceil(t / 1000);
  const h = Math.floor(whole / 3600);
  const m = Math.floor((whole % 3600) / 60);
  const s = String(whole % 60).padStart(2, "0");
  const text = h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
  return tenths && !h ? `${text}.${Math.floor((t % 1000) / 100)}` : text;
}

/** What is left of a timer, by the PC's clock (`pcNow`). */
export function remaining(t: { state: "running"; endsAt: number } | { state: "paused"; remainingMs: number } | { state: "finished" }, pcNow: number): number {
  return t.state === "running" ? Math.max(0, t.endsAt - pcNow) : t.state === "paused" ? t.remainingMs : 0;
}

/** The order a timer tile shows them in: finished first (they want a look), then the next to end, then paused. */
export function orderTimers<T extends { state: string; createdAt: number }>(timers: T[], left: (t: T) => number): T[] {
  const rank = (t: T) => (t.state === "finished" ? 0 : t.state === "running" ? 1 : 2);
  return [...timers].sort((a, b) => rank(a) - rank(b) || left(a) - left(b) || a.createdAt - b.createdAt);
}
