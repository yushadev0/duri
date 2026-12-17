/** When Night Mode is on: always, never, or between two times of day (minutes after midnight). */
export type NightMode = "off" | "on" | "auto";

const DAY = 24 * 60;
/** Times are set in steps of this many minutes. */
export const NIGHT_STEP = 30;

export function isNight({ night, nightFrom, nightTo }: { night: NightMode; nightFrom: number; nightTo: number }, now: Date): boolean {
  if (night !== "auto") return night === "on";
  const at = now.getHours() * 60 + now.getMinutes();
  // Usually over midnight: 23:00 to 07:00.
  return nightFrom < nightTo ? at >= nightFrom && at < nightTo : at >= nightFrom || at < nightTo;
}

/** A step earlier or later, around midnight, and past the other end: the two are never the same. */
export function stepTime(time: number, by: 1 | -1, other: number): number {
  const move = (from: number) => (from + by * NIGHT_STEP + DAY) % DAY;
  const to = move(time);
  return to === other ? move(to) : to;
}

export const isTime = (x: unknown) => typeof x === "number" && Number.isInteger(x) && x >= 0 && x < DAY && x % NIGHT_STEP === 0;
