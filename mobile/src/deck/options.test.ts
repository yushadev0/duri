import { describe, expect, it } from "vitest";
import { difference, orderApps, orderDrives, readCities, readOptions, timeIn } from "./options";

const tokyo = { name: "Tokyo", latitude: 35.69, longitude: 139.69, zone: "Asia/Tokyo" };

describe("stored options", () => {
  it("keeps what the widget has and drops the rest", () => {
    expect(readOptions("clock", { look: "analog", city: tokyo, drive: "D:" })).toEqual({ look: "analog", city: tokyo });
    expect(readOptions("weather", { look: "analog", city: tokyo })).toEqual({ city: tokyo });
    expect(readOptions("clock", { seconds: false })).toEqual({ seconds: false });
    expect(readOptions("weather", { days: 7, seconds: true })).toEqual({ days: 7 });
    expect(readOptions("weather", { days: 5 })).toBeUndefined();
    expect(readOptions("lyrics", { join: false })).toEqual({ join: false });
    expect(readOptions("lyrics", { join: true, background: "cover", cover: true })).toBeUndefined();
    expect(readOptions("lyrics", { background: "theme", cover: false })).toEqual({ background: "theme", cover: false });
    expect(readOptions("disk", { drive: "D:", city: tokyo })).toEqual({ drive: "D:" });
    expect(readOptions("mixer", { app: { id: "a1", name: "Spotify", path: "x" } })).toEqual({ app: { id: "a1", name: "Spotify" } });
    expect(readOptions("mixer", { app: { id: 5, name: "x" } })).toBeUndefined();
    expect(readOptions("music", { drive: "D:" })).toBeUndefined();
  });

  it("drops what is broken", () => {
    expect(readOptions("clock", "x")).toBeUndefined();
    expect(readOptions("clock", { look: "sundial", city: { ...tokyo, latitude: "35" } })).toBeUndefined();
    expect(readOptions("weather", { city: { ...tokyo, longitude: 999 } })).toBeUndefined();
  });
});

it("reads the cities found", () => {
  const json = {
    results: [
      { name: "Tokyo", latitude: 35.69, longitude: 139.69, timezone: "Asia/Tokyo", admin1: "Tokyo", country: "Japan" },
      { name: "Nowhere", latitude: 1, longitude: 1 },
    ],
  };
  expect(readCities(json)).toEqual([{ ...tokyo, region: "Japan" }]);
  expect(readCities({ generationtime_ms: 0.3 })).toEqual([]);
});

describe("time in a city", () => {
  const read = (d: Date | null) => d && [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()];

  it("is the city's own, day included", () => {
    const now = new Date("2026-12-15T22:05:09Z");
    expect(read(timeIn(now, "Asia/Tokyo"))).toEqual([2026, 12, 16, 7, 5, 9]);
    expect(read(timeIn(now, "America/New_York"))).toEqual([2026, 12, 15, 17, 5, 9]);
    expect(read(timeIn(now, "Asia/Kolkata"))).toEqual([2026, 12, 16, 3, 35, 9]);
  });

  it("gets noon and midnight right", () => {
    expect(read(timeIn(new Date("2026-12-15T00:00:00Z"), "UTC"))?.[3]).toBe(0);
    expect(read(timeIn(new Date("2026-12-15T12:00:00Z"), "UTC"))?.[3]).toBe(12);
  });

  it("knows no such zone", () => {
    expect(timeIn(new Date(), "Mars/Olympus")).toBeNull();
  });

  it("says how far it is", () => {
    const now = new Date(2026, 11, 31, 20, 0, 40);
    expect(difference(now, new Date(2027, 0, 1, 2, 0, 40))).toEqual({ days: 1, hours: "+6" });
    expect(difference(now, new Date(2026, 11, 31, 16, 30, 40))).toEqual({ days: 0, hours: "−3:30" });
    expect(difference(now, now)).toEqual({ days: 0, hours: "" });
  });
});

it("puts the chosen drive first, also when it is gone", () => {
  const [c, d] = [{ name: "C:" }, { name: "D:" }];
  expect(orderDrives([c, d])).toEqual([{ name: "C:", drive: c }, { name: "D:", drive: d }]);
  expect(orderDrives([c, d], "D:").map((x) => x.name)).toEqual(["D:", "C:"]);
  expect(orderDrives([c], "E:")).toEqual([{ name: "E:", drive: null }, { name: "C:", drive: c }]);
  expect(orderDrives([d])).toEqual([{ name: "D:", drive: d }]);
  expect(orderDrives([])).toEqual([]);
});

it("puts the chosen app first, also when it is closed", () => {
  const [a, b] = [{ id: "a", name: "A" }, { id: "b", name: "B" }];
  expect(orderApps([a, b]).map((x) => x.id)).toEqual(["a", "b"]);
  expect(orderApps([a, b], { id: "b", name: "Old B" })).toEqual([{ ...b, app: b }, { ...a, app: a }]);
  expect(orderApps([a], { id: "z", name: "Z" })[0]).toEqual({ id: "z", name: "Z", app: null });
});

it("keeps a timer's last length and an agent only where they belong", () => {
  expect(readOptions("timer", { lastMs: 90_000 })).toEqual({ lastMs: 90_000 });
  expect(readOptions("timer", { lastMs: 500 })).toBeUndefined();
  expect(readOptions("timer", { lastMs: 1.5e8 })).toBeUndefined();
  expect(readOptions("clock", { lastMs: 90_000 })).toBeUndefined();
  expect(readOptions("agents", { agent: "codex" })).toEqual({ agent: "codex" });
  expect(readOptions("agents", { agent: "other" })).toBeUndefined();
});
