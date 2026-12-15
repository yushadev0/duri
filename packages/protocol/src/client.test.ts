import { expect, it } from "vitest";
import { nextHosts } from "./client";

const name = "DESKTOP-1.local";

it("keeps the address that answered first, then the name", () => {
  expect(nextHosts("10.0.0.5", ["10.0.0.5"], ["192.168.1.20", "10.0.0.5", name])).toEqual(["10.0.0.5", name, "192.168.1.20"]);
});

it("takes the new address when the name found the PC", () => {
  expect(nextHosts(name, ["192.168.1.20", name], ["192.168.1.77", "172.24.0.1", name])).toEqual(["192.168.1.77", name, "172.24.0.1"]);
});

it("keeps what it knew with a Duri that doesn't say", () => {
  expect(nextHosts("10.0.0.5", ["192.168.1.20", "10.0.0.5"], undefined)).toEqual(["10.0.0.5", "192.168.1.20"]);
  expect(nextHosts("10.0.0.5", ["10.0.0.5"], [1, "", null])).toEqual(["10.0.0.5"]);
});
