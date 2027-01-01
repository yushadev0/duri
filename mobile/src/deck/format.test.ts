import { describe, expect, it } from "vitest";
import { bytes, clockText, elapsed, graphPath, orderTimers, rate, remaining, splitOutput } from "./format";

const KB = 1024;

describe("sizes and speeds", () => {
  it("stay short", () => {
    expect(bytes(0, "en")).toBe("0 B");
    expect(bytes(15.94 * KB ** 3, "en")).toBe("15.9 GB");
    expect(bytes(476.3 * KB ** 3, "en")).toBe("476 GB");
    expect(bytes(1000 * KB ** 3, "en")).toBe("1 TB");
    expect(bytes(1.82 * KB ** 4, "tr")).toBe("1,8 TB");
  });

  it("speeds start at KB", () => {
    expect(rate(0, "en")).toBe("0 KB/s");
    expect(rate(300, "en")).toBe("0 KB/s");
    expect(rate(850 * KB, "en")).toBe("850 KB/s");
    expect(rate(1.25 * KB ** 2, "en")).toBe("1.3 MB/s");
    expect(rate(Number.NaN, "en")).toBe("0 KB/s");
  });
});

describe("graphPath", () => {
  it("puts the newest value at the right edge", () => {
    expect(graphPath([0, 100], 100, 60, 10, 61)?.line).toBe("M59.0 10.0L60.0 0.0");
  });

  it("stays inside and waits for two values", () => {
    expect(graphPath([500, -5], 100, 10, 10, 2)?.line).toBe("M0.0 0.0L10.0 10.0");
    expect(graphPath([5], 100, 10, 10, 2)).toBeNull();
  });
});

it("splits an output's name", () => {
  expect(splitOutput("Hoparlör (Realtek(R) Audio)")).toEqual({ name: "Hoparlör", device: "Realtek(R) Audio" });
  expect(splitOutput("HDMI")).toEqual({ name: "HDMI", device: "" });
});

describe("elapsed", () => {
  it("takes the largest whole unit", () => {
    expect(elapsed(-5)).toEqual({ unit: "seconds", count: 0 });
    expect(elapsed(59_999)).toEqual({ unit: "seconds", count: 59 });
    expect(elapsed(60_000)).toEqual({ unit: "minutes", count: 1 });
    expect(elapsed(3_599_999)).toEqual({ unit: "minutes", count: 59 });
    expect(elapsed(2 * 3_600_000 + 5)).toEqual({ unit: "hours", count: 2 });
  });
});

describe("timers", () => {
  it("read like a clock", () => {
    expect(clockText(0)).toBe("0:00");
    expect(clockText(299_001)).toBe("5:00");
    expect(clockText(299_000)).toBe("4:59");
    expect(clockText(3_600_000)).toBe("1:00:00");
    expect(clockText(5_350, true)).toBe("0:05.3");
    expect(clockText(3_725_900, true)).toBe("1:02:05");
    expect(clockText(-10, true)).toBe("0:00.0");
  });

  it("count down by the PC's clock", () => {
    expect(remaining({ state: "running", endsAt: 10_000 }, 4_000)).toBe(6_000);
    expect(remaining({ state: "running", endsAt: 10_000 }, 12_000)).toBe(0);
    expect(remaining({ state: "paused", remainingMs: 700 }, 99)).toBe(700);
    expect(remaining({ state: "finished" }, 0)).toBe(0);
  });

  it("put finished first, then the next to end", () => {
    const list = [
      { id: "p", state: "paused", createdAt: 1, left: 100 },
      { id: "late", state: "running", createdAt: 2, left: 9_000 },
      { id: "f", state: "finished", createdAt: 3, left: 0 },
      { id: "soon", state: "running", createdAt: 4, left: 1_000 },
    ];
    expect(orderTimers(list, (t) => t.left).map((t) => t.id)).toEqual(["f", "soon", "late", "p"]);
  });
});
