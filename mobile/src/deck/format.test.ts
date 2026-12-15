import { describe, expect, it } from "vitest";
import { bytes, graphPath, rate, splitOutput } from "./format";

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
