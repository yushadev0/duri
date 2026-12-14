/**
 * The encrypted link (docs/MOBILE.md › Encryption). Both sides hold a long-
 * term X25519 key; every connection adds a fresh one on each side. Session
 * keys come from three Diffie-Hellman results (ephemeral-ephemeral, phone
 * ephemeral with PC static, phone static with PC ephemeral) plus, when
 * pairing, the one-time code from the QR. Without the PC's secret key nobody
 * can pose as the PC; without the phone's, nobody can pose as the phone;
 * without the code, nobody can pair.
 *
 * Frames are sealed with XChaCha20-Poly1305 under a key per direction, with
 * a counter for the nonce: a replayed, dropped or reordered frame fails to
 * open and ends the connection.
 *
 * src-tauri/src/remote/crypto.rs is the PC's half; fixtures/link-v1.json
 * holds values both must reproduce.
 */
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { x25519 } from "@noble/curves/ed25519.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import type { Mode } from "./frames";

const LABEL = "duri-link-v1";
const utf8 = new TextEncoder();
const utf8Decode = new TextDecoder();

export interface KeyPair {
  secretKey: Uint8Array;
  publicKey: Uint8Array;
}

/** A new random key pair, or the one for `secretKey`. */
export function keyPair(secretKey?: Uint8Array): KeyPair {
  const secret = secretKey ?? x25519.utils.randomSecretKey();
  return { secretKey: secret, publicKey: x25519.getPublicKey(secret) };
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** The pairing code (16 random bytes in the QR) as the 32-byte pre-shared key. */
export function pairingKey(code: Uint8Array): Uint8Array {
  return sha256(concat(utf8.encode(`${LABEL} pairing`), code));
}

export interface SessionKeys {
  /** Phone → PC. */
  up: Uint8Array;
  /** PC → phone. */
  down: Uint8Array;
}

/** Public keys of everyone in the handshake; they bind the keys to this exact exchange. */
interface Transcript {
  mode: Mode;
  phoneEphemeral: Uint8Array;
  pcEphemeral: Uint8Array;
  phoneStatic: Uint8Array;
  pcStatic: Uint8Array;
}

function derive(t: Transcript, ee: Uint8Array, es: Uint8Array, se: Uint8Array, psk: Uint8Array | null): SessionKeys {
  const salt = sha256(concat(utf8.encode(LABEL), utf8.encode(t.mode), t.phoneEphemeral, t.pcEphemeral, t.phoneStatic, t.pcStatic));
  const ikm = concat(ee, es, se, psk ?? new Uint8Array(32));
  const okm = hkdf(sha256, ikm, salt, utf8.encode(`${LABEL} keys`), 64);
  return { up: okm.slice(0, 32), down: okm.slice(32) };
}

/** The phone's side. `psk` is `pairingKey(code)` when pairing, else null. */
export function phoneSession(opts: {
  mode: Mode;
  phone: KeyPair;
  phoneEphemeral: KeyPair;
  pcStatic: Uint8Array;
  pcEphemeral: Uint8Array;
  psk: Uint8Array | null;
}): SessionKeys {
  const { phone, phoneEphemeral, pcStatic, pcEphemeral } = opts;
  return derive(
    { mode: opts.mode, phoneEphemeral: phoneEphemeral.publicKey, pcEphemeral, phoneStatic: phone.publicKey, pcStatic },
    x25519.getSharedSecret(phoneEphemeral.secretKey, pcEphemeral),
    x25519.getSharedSecret(phoneEphemeral.secretKey, pcStatic),
    x25519.getSharedSecret(phone.secretKey, pcEphemeral),
    opts.psk,
  );
}

/** The PC's side, for tests (the PC itself is Rust). */
export function pcSession(opts: {
  mode: Mode;
  pc: KeyPair;
  pcEphemeral: KeyPair;
  phoneStatic: Uint8Array;
  phoneEphemeral: Uint8Array;
  psk: Uint8Array | null;
}): SessionKeys {
  const { pc, pcEphemeral, phoneStatic, phoneEphemeral } = opts;
  return derive(
    { mode: opts.mode, phoneEphemeral, pcEphemeral: pcEphemeral.publicKey, phoneStatic, pcStatic: pc.publicKey },
    x25519.getSharedSecret(pcEphemeral.secretKey, phoneEphemeral),
    x25519.getSharedSecret(pc.secretKey, phoneEphemeral),
    x25519.getSharedSecret(pcEphemeral.secretKey, phoneStatic),
    opts.psk,
  );
}

/** The 24-byte nonce for frame number `n` (little-endian in the first 8 bytes). */
function nonce(n: number): Uint8Array {
  const out = new Uint8Array(24);
  let v = n;
  for (let i = 0; i < 8; i++) {
    out[i] = v % 256;
    v = Math.floor(v / 256);
  }
  return out;
}

/** One direction's sealing or opening, counting frames. */
export class Channel {
  private sent = 0;
  private received = 0;

  constructor(
    private readonly sendKey: Uint8Array,
    private readonly receiveKey: Uint8Array,
  ) {}

  static phone(keys: SessionKeys): Channel {
    return new Channel(keys.up, keys.down);
  }

  static pc(keys: SessionKeys): Channel {
    return new Channel(keys.down, keys.up);
  }

  seal(text: string): Uint8Array {
    return xchacha20poly1305(this.sendKey, nonce(this.sent++)).encrypt(utf8.encode(text));
  }

  /** Throws when the frame was tampered with, replayed or is out of order. */
  open(frame: Uint8Array): string {
    const plain = xchacha20poly1305(this.receiveKey, nonce(this.received)).decrypt(frame);
    this.received++;
    return utf8Decode.decode(plain);
  }
}

// ---- base64url, for keys in JSON and the QR (no padding) ----

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

export function toBase64Url(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    const chars = [18, 12, 6, 0].map((s) => ALPHABET[(n >> s) & 63]);
    out += chars.slice(0, Math.min(4, bytes.length - i + 1)).join("");
  }
  return out;
}

export function fromBase64Url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const c of text) {
    value = ((value << 6) | ALPHABET.indexOf(c)) & 0xffff;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out.push((value >> bits) & 255);
    }
  }
  return Uint8Array.from(out);
}
