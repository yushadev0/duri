/** The Reactive look's envelope: how a raw output level becomes a calm, breathing value. */

export interface Envelope {
  /** Recent loudest peak, decaying slowly: quiet songs still fill the circle. */
  peak: number;
  /** Smoothed, normalised level, 0 – 1. */
  value: number;
}

const PEAK_HALF_LIFE_MS = 4000;
const ATTACK_MS = 40;
const RELEASE_MS = 240;
/** Below this the music is treated as silence, not boosted. */
const FLOOR = 0.04;

/**
 * Follows the meter like a VU needle: rises fast, falls slowly, and scales
 * to the song's own loudness. Slow on purpose, so the circle breathes with
 * the music instead of flickering.
 */
export function follow(env: Envelope, raw: number, dtMs: number): Envelope {
  const peak = Math.max(raw, env.peak * Math.pow(0.5, dtMs / PEAK_HALF_LIFE_MS), FLOOR);
  const target = Math.min(1, Math.max(0, raw / peak));
  const k = 1 - Math.pow(0.5, dtMs / (target > env.value ? ATTACK_MS : RELEASE_MS));
  return { peak, value: env.value + (target - env.value) * k };
}
