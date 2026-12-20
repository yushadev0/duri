import { expect, it } from "vitest";
import { targetAt, targetsSize } from "../../island/DropTargets";
import { finished, isActive, secondsLeft, type Transfer } from "./store";

const t = (id: string, status: Transfer["status"]): Transfer => ({ id, device: "d", phone: "P", incoming: true, name: id, size: 100, done: 40, speed: 20, status, error: null, path: null });

it("tells what ended since the last list", () => {
  const before = [t("a", "running"), t("b", "waiting"), t("c", "done"), t("d", "running")];
  const now = [t("a", "done"), t("b", "failed"), t("c", "done"), t("d", "cancelled"), t("e", "done")];
  expect(finished(before, now)).toEqual(["a", "b"]);
});

it("doesn't keep the pill for a phone that is away", () => {
  const here = [{ id: "d", name: "P" }];
  expect([isActive(t("a", "waiting"), here), isActive(t("a", "waiting"), []), isActive(t("a", "running"), []), isActive(t("a", "paused"), here)]).toEqual([true, false, true, false]);
  expect(secondsLeft(t("a", "running"))).toBe(3);
  expect(secondsLeft(t("a", "paused"))).toBeNull();
});

it("finds the drop target under the pointer", () => {
  expect(targetsSize(2).w).toBe(400);
  // The island's window is 640 wide: two targets from 120 to 520.
  expect([0, 121, 319, 321, 639].map((x) => targetAt(x, 2))).toEqual([0, 0, 0, 1, 1]);
  expect(targetAt(320, 3)).toBe(1);
});
