/// <reference types="node" />
/**
 * Against Duri's real server. Started by the Rust test
 * `remote::tests::real_phone_pairs_and_resumes` (cargo test --lib real_phone -- --ignored),
 * which passes the pairing QR in DURI_E2E_URL. Skipped otherwise.
 */
import process from "node:process";
import { describe, expect, it } from "vitest";
import { LinkClient, type ClientOptions, type SocketLike, type Status } from "./client";
import { keyPair } from "./link";
import { parsePairUrl } from "./pair";

const url = process.env.DURI_E2E_URL;

function run(opts: Omit<ClientOptions, "socket" | "onStatus" | "name" | "platform" | "app">, until: (s: Status) => boolean) {
  return new Promise<{ client: LinkClient; status: Status }>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timed out")), 10_000);
    const client: LinkClient = new LinkClient({
      ...opts,
      socket: (u) => new WebSocket(u) as unknown as SocketLike,
      name: "Test Phone",
      platform: "test",
      app: "Duri Mobile e2e",
      onStatus: (status) => {
        if (until(status)) {
          clearTimeout(timer);
          resolve({ client, status });
        }
      },
    });
    client.start();
  });
}

describe.skipIf(!url)("against Duri", () => {
  it("pairs, resumes, and refuses what it should", async () => {
    const offer = parsePairUrl(url!)!;
    expect(offer).not.toBeNull();
    const pc = { key: offer.pcKey, hosts: offer.hosts, port: offer.port, name: offer.name };
    const phone = keyPair();
    const deviceId = "e2e-0000-1111-2222-333344445555";

    // Pair with the QR's code.
    let paired = false;
    const first = await run({ deviceId, phone, pc, code: offer.code, onPaired: () => (paired = true) }, (s) => s.state === "connected" || s.state === "failed");
    expect(first.status.state).toBe("connected");
    expect(paired).toBe(true);
    const info = await first.client.call<{ name: string; protocol: number }>("pc.info");
    expect(info.protocol).toBe(1);
    await expect(first.client.call("no.such.method")).rejects.toThrow("unknownMethod");
    first.client.stop();

    // Come back without a code.
    const again = await run({ deviceId, phone, pc }, (s) => s.state === "connected" || s.state === "failed");
    expect(again.status.state).toBe("connected");
    again.client.stop();

    // The code worked once.
    const reuse = await run({ deviceId: "e2e-other-device-0001", phone: keyPair(), pc, code: offer.code }, (s) => s.state === "failed");
    expect(reuse.status).toEqual({ state: "failed", reason: "pairing" });

    // A phone the PC doesn't know, or one with another key.
    const stranger = await run({ deviceId: "e2e-stranger-000001", phone: keyPair(), pc }, (s) => s.state === "failed");
    expect(stranger.status).toEqual({ state: "failed", reason: "unpaired" });
    const impostor = await run({ deviceId, phone: keyPair(), pc }, (s) => s.state === "failed");
    expect(impostor.status).toEqual({ state: "failed", reason: "unpaired" });
  });
});
