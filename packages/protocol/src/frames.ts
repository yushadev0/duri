/**
 * What Duri (the PC) and Duri Mobile say to each other. Mirrored by hand in
 * src-tauri/src/remote/protocol.rs; fixtures/ keeps the two in step.
 */

/** Bumped when either side would misread the other. */
export const PROTOCOL = 1;

/** Duri listens here on the LAN while Duri Mobile is on (47321 stays local, for hooks). */
export const PORT = 47322;

export type Mode = "pair" | "resume";

/** Why the PC turned a connection away, before or after the handshake. */
export type ErrorCode =
  | "unpaired" // the PC doesn't know this device (removed, or Duri's data was reset)
  | "pairing" // the pairing code is wrong, used or expired
  | "version"; // the two speak different protocol versions

/** Sent in the clear (JSON text frames) to set up the encrypted link. */
export type ClearFrame =
  /** Phone → PC: who it is and its keys for this connection (public keys, base64url). */
  | { t: "init"; v: number; mode: Mode; device: string; e: string; s: string }
  /** PC → phone: the PC's key for this connection. */
  | { t: "accept"; v: number; e: string }
  | { t: "error"; code: ErrorCode };

/** Sent sealed (binary frames) once the link is up. */
export type Frame =
  /** First sealed frame each way. The PC's says where it can be reached now: its addresses and its name on the network. */
  | { t: "hello"; protocol: number; app: string; name: string; platform?: string; hosts?: string[] }
  | { t: "ping" }
  | { t: "pong" }
  /** Phone → PC: the topics it wants events for (replaces the previous list). */
  | { t: "sub"; topics: string[] }
  | { t: "event"; topic: string; data: unknown }
  | { t: "call"; id: number; method: string; args?: unknown }
  | { t: "result"; id: number; ok: boolean; data?: unknown; error?: string }
  /** PC → phone, before closing: why. */
  | { t: "bye"; reason: "removed" | "disabled" | "quit" };
