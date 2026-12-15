/**
 * The pairing QR: `duri://pair?v=1&h=<IPs>&p=<port>&k=<PC key>&c=<code>&n=<PC name>`.
 * Built by the PC (src-tauri/src/remote/mod.rs), read by the phone.
 */
import { fromBase64Url, toBase64Url } from "./link";

export interface PairOffer {
  version: number;
  /** The PC's LAN addresses, best first, then its `.local` name. */
  hosts: string[];
  port: number;
  /** The PC's long-term public key (32 bytes). */
  pcKey: Uint8Array;
  /** One-time code (16 bytes), valid for a couple of minutes. */
  code: Uint8Array;
  /** The PC's name, to show before connecting. */
  name: string;
}

export function pairUrl(o: PairOffer): string {
  const q = [
    `v=${o.version}`,
    `h=${o.hosts.map(encodeURIComponent).join(",")}`,
    `p=${o.port}`,
    `k=${toBase64Url(o.pcKey)}`,
    `c=${toBase64Url(o.code)}`,
    `n=${encodeURIComponent(o.name)}`,
  ];
  return `duri://pair?${q.join("&")}`;
}

/** The offer in a scanned QR, or null when it isn't one of Duri's. */
export function parsePairUrl(text: string): PairOffer | null {
  const m = /^duri:\/\/pair\?(.*)$/.exec(text.trim());
  if (!m) return null;
  const q = new Map<string, string>();
  for (const part of m[1].split("&")) {
    const at = part.indexOf("=");
    if (at > 0) q.set(part.slice(0, at), part.slice(at + 1));
  }
  const version = Number(q.get("v"));
  const port = Number(q.get("p"));
  const pcKey = fromBase64Url(q.get("k") ?? "");
  const code = fromBase64Url(q.get("c") ?? "");
  let hosts: string[];
  let name: string;
  try {
    hosts = (q.get("h") ?? "").split(",").filter(Boolean).map(decodeURIComponent);
    name = decodeURIComponent(q.get("n") ?? "");
  } catch {
    return null;
  }
  if (!Number.isInteger(version) || version < 1) return null;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (pcKey?.length !== 32 || code?.length !== 16 || hosts.length === 0) return null;
  return { version, hosts, port, pcKey, code, name };
}
