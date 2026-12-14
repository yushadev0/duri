import { describe, expect, it } from "vitest";
import { currentPosition, type MusicState } from "./topics";

const playing = { playing: true, positionMs: 10_000, durationMs: 60_000, positionUpdatedAt: 1_000_000 } as MusicState;

describe("currentPosition", () => {
  it("extrapolates by the PC's clock", () => {
    // The phone's clock is 3 s behind the PC's: offset +3000.
    expect(currentPosition(playing, 1_000_000 - 3_000 + 5_000, 3_000)).toBe(15_000);
    // Without the offset the same moment would read 3 s early.
    expect(currentPosition(playing, 1_000_000 - 3_000 + 5_000)).toBe(12_000);
  });

  it("stops at the ends and when paused", () => {
    expect(currentPosition(playing, 9_999_999)).toBe(60_000);
    expect(currentPosition(playing, 0)).toBe(10_000);
    expect(currentPosition({ ...playing, playing: false }, 1_005_000)).toBe(10_000);
  });
});
