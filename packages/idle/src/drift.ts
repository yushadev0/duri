/**
 * Burn-in protection for Idle: the content moves one physical pixel at a
 * time, too little to notice, and over the hours covers a whole area instead
 * of pacing one line. One pixel alone would not be enough: a clock digit's
 * stroke is many pixels wide, so the steps have to add up.
 */

/** -range … range and back, one step at a time. */
function bounce(step: number, range: number): number {
  const at = step % (4 * range);
  return at < 2 * range ? at - range : 3 * range - at;
}

/** Offset in physical pixels after `step` steps, at most `range` (+1 down) each way. */
export function driftAt(step: number, range: number): { x: number; y: number } {
  // Slightly different ranges, so the diagonal shifts on every pass.
  return { x: bounce(step, range), y: bounce(step, range + 1) };
}
