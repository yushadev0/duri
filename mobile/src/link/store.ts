/**
 * What the phone keeps between launches, in the Keychain / Keystore: its own
 * id and key pair, and the PC it's paired with.
 */
import { fromBase64Url, keyPair, toBase64Url, type KeyPair, type Pc } from "@duri/protocol";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";

const IDENTITY = "duri.identity";
const PC = "duri.pc";

export interface Identity {
  deviceId: string;
  phone: KeyPair;
}

/** The phone's identity, made on first launch. */
export async function loadIdentity(): Promise<Identity> {
  const raw = await SecureStore.getItemAsync(IDENTITY);
  if (raw) {
    try {
      const v = JSON.parse(raw) as { id: string; secret: string };
      const secret = fromBase64Url(v.secret);
      if (secret?.length === 32) return { deviceId: v.id, phone: keyPair(secret) };
    } catch {
      // Damaged: make a new one below (the PC will need a new pairing).
    }
  }
  const identity = { deviceId: Crypto.randomUUID(), phone: keyPair() };
  await SecureStore.setItemAsync(IDENTITY, JSON.stringify({ id: identity.deviceId, secret: toBase64Url(identity.phone.secretKey) }));
  return identity;
}

export async function loadPc(): Promise<Pc | null> {
  const raw = await SecureStore.getItemAsync(PC);
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { key: string; hosts: string[]; port: number; name: string };
    const key = fromBase64Url(v.key);
    if (key?.length !== 32 || !Array.isArray(v.hosts)) return null;
    return { key, hosts: v.hosts, port: v.port, name: v.name };
  } catch {
    return null;
  }
}

export async function savePc(pc: Pc) {
  await SecureStore.setItemAsync(PC, JSON.stringify({ key: toBase64Url(pc.key), hosts: pc.hosts, port: pc.port, name: pc.name }));
}

export async function forgetPc() {
  await SecureStore.deleteItemAsync(PC);
}
