/**
 * The phone's connection to Duri: tries the PC's addresses, runs the
 * handshake (link.ts), keeps the link alive with pings and comes back after
 * drops. Platform-free: give it a WebSocket class (React Native's, or
 * Node's in tests).
 */
import type { ClearFrame, ErrorCode, Frame, Mode } from "./frames";
import { PROTOCOL } from "./frames";
import { Channel, fromBase64Url, keyPair, pairingKey, phoneSession, toBase64Url, type KeyPair } from "./link";

export const PING_EVERY = 15_000;
/** No frame for this long and the link counts as gone. */
export const SILENCE = 45_000;
/** Per address: how long to wait for the socket to open and the handshake to finish. */
export const CONNECT_TIMEOUT = 5_000;
const BACKOFF = [1_000, 2_000, 4_000, 8_000, 15_000, 30_000];

/** The parts of a WebSocket the client uses (DOM, React Native and Node all have them). */
export interface SocketLike {
  binaryType: string;
  readyState: number;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  send(data: string | ArrayBuffer): void;
  close(): void;
}
export type SocketFactory = (url: string) => SocketLike;

export interface Pc {
  /** The PC's long-term public key, from the QR. */
  key: Uint8Array;
  hosts: string[];
  port: number;
  name: string;
}

export type Status =
  | { state: "connecting"; host: string; attempt: number }
  | { state: "connected"; host: string; pcName: string; app: string }
  /** Will try again by itself after `retryIn` ms. */
  | { state: "offline"; reason: "unreachable" | "closed" | "disabled"; retryIn: number }
  /** Won't try again: pair again (or update an app). */
  | { state: "failed"; reason: ErrorCode | "removed" }
  | { state: "stopped" };

export interface ClientOptions {
  socket: SocketFactory;
  /** Device id (stable, a UUID) and the phone's long-term key pair. */
  deviceId: string;
  phone: KeyPair;
  pc: Pc;
  /** Pairing: the one-time code from the QR. Without it the client resumes. */
  code?: Uint8Array;
  /** Shown on the PC. */
  name: string;
  platform: string;
  app: string;
  onStatus(status: Status): void;
  /** Sealed frames other than hello, pong, result and bye. */
  onFrame?(frame: Frame): void;
  /** Pairing worked: keep `pc` (with the host that answered first) and resume from now on. */
  onPaired?(pc: Pc): void;
}

const toBuffer = (b: Uint8Array): ArrayBuffer => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

/** Message data as bytes, or the text of a text frame. */
async function payload(data: unknown): Promise<Uint8Array | string | null> {
  if (typeof data === "string") return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (data && typeof (data as Blob).arrayBuffer === "function") return new Uint8Array(await (data as Blob).arrayBuffer());
  return null;
}

export class LinkClient {
  private o: ClientOptions;
  private mode: Mode;
  private socket: SocketLike | null = null;
  private channel: Channel | null = null;
  private stopped = true;
  private attempt = 0;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private pinger: ReturnType<typeof setInterval> | null = null;
  private heard = 0;
  private nextCall = 1;
  private calls = new Map<number, { resolve(v: unknown): void; reject(e: Error): void }>();
  private status: Status = { state: "stopped" };
  private topics: string[] = [];

  constructor(options: ClientOptions) {
    this.o = options;
    this.mode = options.code ? "pair" : "resume";
  }

  get current(): Status {
    return this.status;
  }

  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.attempt = 0;
    this.connect(0);
  }

  stop() {
    this.stopped = true;
    this.teardown();
    this.setStatus({ state: "stopped" });
  }

  /** Try now instead of waiting out the backoff (app came to the foreground, network changed). */
  retryNow() {
    if (this.stopped || this.status.state === "connected" || this.status.state === "connecting") return;
    if (this.status.state === "failed") return;
    this.teardown();
    this.connect(0);
  }

  send(frame: Frame) {
    if (!this.channel || !this.socket) return false;
    this.socket.send(toBuffer(this.channel.seal(JSON.stringify(frame))));
    return true;
  }

  /** Topics to receive events for (replaces the list); sent again on every reconnect. */
  subscribe(topics: string[]) {
    this.topics = [...topics];
    if (this.status.state === "connected") this.send({ t: "sub", topics: this.topics });
  }

  call<T = unknown>(method: string, args?: unknown): Promise<T> {
    const id = this.nextCall++;
    return new Promise<T>((resolve, reject) => {
      if (!this.send({ t: "call", id, method, args })) return reject(new Error("offline"));
      this.calls.set(id, { resolve: resolve as (v: unknown) => void, reject });
    });
  }

  private setStatus(s: Status) {
    this.status = s;
    this.o.onStatus(s);
  }

  private later(ms: number, f: () => void) {
    this.timers.push(setTimeout(f, ms));
  }

  private teardown() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    if (this.pinger) clearInterval(this.pinger);
    this.pinger = null;
    this.channel = null;
    const s = this.socket;
    this.socket = null;
    if (s) {
      s.onopen = s.onmessage = s.onclose = s.onerror = null;
      try {
        s.close();
      } catch {
        // already closed
      }
    }
    for (const c of this.calls.values()) c.reject(new Error("offline"));
    this.calls.clear();
  }

  /** Tries `hosts[index]`; on failure the next one, then waits and starts over. */
  private connect(index: number) {
    if (this.stopped) return;
    const host = this.o.pc.hosts[index];
    if (host === undefined) {
      this.offline("unreachable");
      return;
    }
    this.setStatus({ state: "connecting", host, attempt: this.attempt });
    let done = false;
    const next = () => {
      if (done || this.stopped) return;
      done = true;
      this.teardown();
      this.connect(index + 1);
    };
    let socket: SocketLike;
    try {
      socket = this.o.socket(`ws://${host.includes(":") ? `[${host}]` : host}:${this.o.pc.port}`);
    } catch {
      next();
      return;
    }
    this.socket = socket;
    socket.binaryType = "arraybuffer";
    this.later(CONNECT_TIMEOUT, () => this.channel === null && next());

    const ephemeral = keyPair();
    socket.onopen = () => {
      socket.send(
        JSON.stringify({
          t: "init",
          v: PROTOCOL,
          mode: this.mode,
          device: this.o.deviceId,
          e: toBase64Url(ephemeral.publicKey),
          s: toBase64Url(this.o.phone.publicKey),
        } satisfies ClearFrame),
      );
    };
    socket.onerror = () => {
      if (this.status.state === "connecting") next();
    };
    socket.onclose = () => {
      if (done) return;
      done = true;
      if (this.status.state === "connected") {
        this.teardown();
        this.offline("closed");
      } else if (this.status.state === "connecting") {
        this.teardown();
        this.connect(index + 1);
      }
    };
    let connected = false;
    socket.onmessage = async (ev) => {
      const data = await payload(ev.data);
      if (data === null || this.socket !== socket) return;
      if (typeof data === "string") {
        let frame: ClearFrame;
        try {
          frame = JSON.parse(data) as ClearFrame;
        } catch {
          return;
        }
        if (frame.t === "error") {
          done = true;
          this.teardown();
          this.fail(frame.code);
        } else if (frame.t === "accept" && !this.channel) {
          const pcEphemeral = fromBase64Url(frame.e);
          if (!pcEphemeral || pcEphemeral.length !== 32) return next();
          try {
            const keys = phoneSession({
              mode: this.mode,
              phone: this.o.phone,
              phoneEphemeral: ephemeral,
              pcStatic: this.o.pc.key,
              pcEphemeral,
              psk: this.mode === "pair" && this.o.code ? pairingKey(this.o.code) : null,
            });
            this.channel = Channel.phone(keys);
          } catch {
            return next();
          }
          this.send({ t: "hello", protocol: PROTOCOL, app: this.o.app, name: this.o.name, platform: this.o.platform });
        }
        return;
      }
      if (!this.channel) return;
      let frame: Frame;
      try {
        frame = JSON.parse(this.channel.open(data)) as Frame;
      } catch {
        // A frame that doesn't open is an attack or a bug: drop the link.
        done = true;
        this.teardown();
        this.offline("closed");
        return;
      }
      this.heard = Date.now();
      if (!connected) {
        if (frame.t !== "hello") return;
        connected = true;
        this.attempt = 0;
        this.timers.forEach(clearTimeout);
        this.timers = [];
        if (this.mode === "pair") {
          // Resume from now on; the address that answered goes first.
          this.mode = "resume";
          const pc = { ...this.o.pc, hosts: [host, ...this.o.pc.hosts.filter((h) => h !== host)] };
          this.o.pc = pc;
          this.o.code = undefined;
          this.o.onPaired?.(pc);
        }
        if (this.topics.length) this.send({ t: "sub", topics: this.topics });
        this.setStatus({ state: "connected", host, pcName: frame.name, app: frame.app });
        this.pinger = setInterval(() => {
          if (Date.now() - this.heard > SILENCE) {
            this.teardown();
            this.offline("closed");
          } else this.send({ t: "ping" });
        }, PING_EVERY);
        return;
      }
      switch (frame.t) {
        case "pong":
          return;
        case "result": {
          const call = this.calls.get(frame.id);
          this.calls.delete(frame.id);
          if (frame.ok) call?.resolve(frame.data);
          else call?.reject(new Error(frame.error ?? "failed"));
          return;
        }
        case "bye":
          done = true;
          this.teardown();
          if (frame.reason === "removed") this.fail("removed");
          else this.offline(frame.reason === "disabled" ? "disabled" : "closed");
          return;
        default:
          this.o.onFrame?.(frame);
      }
    };
  }

  private offline(reason: "unreachable" | "closed" | "disabled") {
    if (this.stopped) return;
    const retryIn = BACKOFF[Math.min(this.attempt, BACKOFF.length - 1)];
    this.attempt++;
    this.setStatus({ state: "offline", reason, retryIn });
    this.later(retryIn, () => this.connect(0));
  }

  private fail(reason: ErrorCode | "removed") {
    this.stopped = true;
    this.teardown();
    this.setStatus({ state: "failed", reason });
  }
}
