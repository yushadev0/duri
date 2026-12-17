import { describe, expect, it } from "vitest";
import { isNight, isTime, stepTime } from "./night";

const at = (h: number, m = 0) => new Date(2026, 11, 17, h, m);

describe("isNight", () => {
  const over = { night: "auto", nightFrom: 23 * 60, nightTo: 7 * 60 } as const;
  it("runs over midnight, from the first minute to just before the last", () => {
    expect([at(22, 59), at(23), at(0), at(6, 59), at(7), at(12)].map((d) => isNight(over, d))).toEqual([false, true, true, true, false, false]);
  });
  it("runs within a day", () => {
    const day = { night: "auto", nightFrom: 60, nightTo: 8 * 60 } as const;
    expect([at(0, 59), at(1), at(7, 59), at(8), at(23)].map((d) => isNight(day, d))).toEqual([false, true, true, false, false]);
  });
  it("ignores the times when on or off", () => {
    expect(isNight({ ...over, night: "on" }, at(12))).toBe(true);
    expect(isNight({ ...over, night: "off" }, at(0))).toBe(false);
  });
});

describe("stepTime", () => {
  it("goes around midnight", () => {
    expect(stepTime(23 * 60 + 30, 1, 420)).toBe(0);
    expect(stepTime(0, -1, 420)).toBe(23 * 60 + 30);
  });
  it("skips the other end", () => {
    expect(stepTime(390, 1, 420)).toBe(450);
    expect(stepTime(450, -1, 420)).toBe(390);
  });
});

it("knows a time", () => {
  expect([0, 1410, 1440, -30, 15, "0", null].map(isTime)).toEqual([true, true, false, false, false, false, false]);
});
