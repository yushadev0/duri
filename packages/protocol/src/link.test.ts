import { describe, expect, it } from "vitest";
import fixture from "../fixtures/link-v1.json";
import { Channel, fromBase64Url, keyPair, pairingKey, pcSession, phoneSession, toBase64Url } from "./link";
import { pairUrl, parsePairUrl } from "./pair";

const bytes = (hex: string) => Uint8Array.from(hex.match(/../g)!.map((h) => parseInt(h, 16)));
const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");

const pc = keyPair(bytes(fixture.pcSecret));
const pcE = keyPair(bytes(fixture.pcEphemeralSecret));
const phone = keyPair(bytes(fixture.phoneSecret));
const phoneE = keyPair(bytes(fixture.phoneEphemeralSecret));
const code = bytes(fixture.code);

function sessions(mode: "pair" | "resume", phonePsk = mode === "pair" ? pairingKey(code) : null) {
  const pcPsk = mode === "pair" ? pairingKey(code) : null;
  return {
    phone: phoneSession({ mode, phone, phoneEphemeral: phoneE, pcStatic: pc.publicKey, pcEphemeral: pcE.publicKey, psk: phonePsk }),
    pc: pcSession({ mode, pc, pcEphemeral: pcE, phoneStatic: phone.publicKey, phoneEphemeral: phoneE.publicKey, psk: pcPsk }),
  };
}

describe("link", () => {
  it("reproduces the fixture the Rust side checks too", () => {
    expect(hex(pc.publicKey)).toBe(fixture.pcPublic);
    expect(hex(pairingKey(code))).toBe(fixture.psk);
    for (const mode of ["pair", "resume"] as const) {
      const keys = sessions(mode).phone;
      expect(hex(keys.up)).toBe(fixture[mode].up);
      expect(hex(keys.down)).toBe(fixture[mode].down);
      const ch = Channel.phone(keys);
      expect(ch.open(bytes(fixture[mode].down0))).toBe('{"t":"pong"}');
      expect(ch.open(bytes(fixture[mode].down1))).toBe('{"t":"pong"}');
    }
  });

  it("both sides agree and talk", () => {
    const s = sessions("resume");
    const onPhone = Channel.phone(s.phone);
    const onPc = Channel.pc(s.pc);
    expect(onPc.open(onPhone.seal("hello"))).toBe("hello");
    expect(onPhone.open(onPc.seal("çğüşöı 🎵"))).toBe("çğüşöı 🎵");
  });

  it("a wrong pairing code gives other keys", () => {
    const s = sessions("pair", pairingKey(new Uint8Array(16)));
    expect(() => Channel.pc(s.pc).open(Channel.phone(s.phone).seal("hi"))).toThrow();
  });

  it("refuses tampered, replayed and reordered frames", () => {
    const s = sessions("resume");
    const tx = Channel.phone(s.phone);
    const a = tx.seal("a");
    const b = tx.seal("b");
    const tampered = a.slice();
    tampered[0] ^= 1;
    expect(() => Channel.pc(s.pc).open(tampered)).toThrow();
    expect(() => Channel.pc(s.pc).open(b)).toThrow(); // b before a
    const rx = Channel.pc(s.pc);
    expect(rx.open(a)).toBe("a");
    expect(() => rx.open(a)).toThrow(); // a again
  });

  it("base64url round-trips every length", () => {
    for (let n = 0; n < 40; n++) {
      const b = Uint8Array.from({ length: n }, (_, i) => (i * 37 + n) % 256);
      expect(fromBase64Url(toBase64Url(b))).toEqual(b);
    }
    expect(toBase64Url(code)).toBe(fixture.codeBase64Url);
    expect(fromBase64Url("a+b/")).toBeNull();
    expect(fromBase64Url("abcde")).toBeNull();
  });
});

describe("pairing QR", () => {
  const offer = { version: 1, hosts: ["192.168.1.20", "10.0.0.5"], port: 47322, pcKey: pc.publicKey, code, name: "Masaüstü PC" };

  it("round-trips", () => {
    const url = pairUrl(offer);
    expect(url.startsWith("duri://pair?v=1&h=192.168.1.20,10.0.0.5&p=47322&k=")).toBe(true);
    expect(parsePairUrl(url)).toEqual(offer);
  });

  it("refuses what isn't Duri's", () => {
    expect(parsePairUrl("https://example.com")).toBeNull();
    expect(parsePairUrl(pairUrl({ ...offer, hosts: [] }))).toBeNull();
    expect(parsePairUrl(pairUrl({ ...offer, code: new Uint8Array(4) }))).toBeNull();
    expect(parsePairUrl(pairUrl(offer).replace("p=47322", "p=99999"))).toBeNull();
    expect(parsePairUrl(pairUrl(offer).replace("n=", "n=%E0%A4%A"))).toBeNull();
  });
});
