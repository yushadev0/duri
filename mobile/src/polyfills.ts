/**
 * The link's crypto (@noble, in packages/protocol) asks for
 * `crypto.getRandomValues`, which Hermes doesn't have; expo-crypto draws
 * from the OS's secure random source.
 */
import * as Crypto from "expo-crypto";

const g = globalThis as { crypto?: { getRandomValues?: unknown } };
if (!g.crypto) g.crypto = {};
if (typeof g.crypto.getRandomValues !== "function") {
  g.crypto.getRandomValues = Crypto.getRandomValues;
}
