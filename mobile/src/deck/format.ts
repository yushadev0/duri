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
