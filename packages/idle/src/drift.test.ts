import { expect, it } from "vitest";
import { driftAt } from "./drift";

it("moves exactly one pixel at a time and stays in range", () => {
  let last = driftAt(0, 30);
  for (let i = 1; i < 10_000; i++) {
    const at = driftAt(i, 30);
    expect(Math.abs(at.x - last.x)).toBe(1);
    expect(Math.abs(at.y - last.y)).toBe(1);
    expect(Math.abs(at.x)).toBeLessThanOrEqual(30);
    expect(Math.abs(at.y)).toBeLessThanOrEqual(31);
    last = at;
  }
});

it("covers an area, not a line", () => {
  const seen = new Set<string>();
  for (let i = 0; i < 4000; i++) {
    const { x, y } = driftAt(i, 30);
    seen.add(`${x},${y}`);
  }
  // Pacing one diagonal would be about 60 places.
  expect(seen.size).toBeGreaterThan(1000);
});
