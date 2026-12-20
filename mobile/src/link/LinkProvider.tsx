/**
 * The app's one connection to the paired PC, for every screen: its status,
 * pairing, forgetting. Wraps LinkClient from packages/protocol.
 */
import { CABLE, LinkClient, ON_DEMAND, TOPICS, type DeckButton, type Method, type Methods, type PairOffer, type Pc, type SocketLike, type Status, type Topic } from "@duri/protocol";
import Constants from "expo-constants";
import * as Device from "expo-device";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import DuriNative from "../../modules/duri-native";
import { forgetButtons, keepButtons, restoreButtons } from "./buttons";
import { forgetPc, loadIdentity, loadPc, savePc, type Identity } from "./store";
import { clearTopics, setTopic } from "./topics";

export type PairError = "unreachable" | "pairing" | "version" | "other";

interface Link {
  /** False until the Keychain has been read. */
  ready: boolean;
  pc: Pc | null;
  status: Status;
  deviceName: string;
  /** Resolves with the PC's name when paired; rejects with a PairError. */
  pair(offer: PairOffer): Promise<string>;
  forget(): Promise<void>;
  retryNow(): void;
  /** Rejects with "offline" when not connected, or with the PC's error code. */
  call<M extends Method>(method: M, ...args: Methods[M]["args"] extends undefined ? [] : [Methods[M]["args"]]): Promise<Methods[M]["result"]>;
  /** PC clock minus this device's clock, in ms (0 until measured). */
  clockOffset: number;
  /** Subscribes to an on-demand topic until the returned function is called. */
  want(topic: Topic): () => void;
}

const LinkContext = createContext<Link | null>(null);

/** How often to look for a cable, in ms, and how long to leave one alone that led nowhere. */
const CABLE_LOOK = 3000;
const CABLE_REST = 60_000;

export const deviceName = Device.modelName ?? Device.deviceName ?? (Platform.OS === "ios" ? "iPhone" : "Android");
const appName = `Duri Mobile ${Constants.expoConfig?.version ?? ""}`.trim();
const socket = (url: string) => new WebSocket(url) as unknown as SocketLike;

export function LinkProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [pc, setPc] = useState<Pc | null>(null);
  const [status, setStatus] = useState<Status>({ state: "stopped" });
  const [clockOffset, setClockOffset] = useState(0);
  const identity = useRef<Identity | null>(null);
  /** On-demand topics and how many screens want each. */
  const wanted = useRef(new Map<Topic, number>());
  const topics = useCallback(() => [...TOPICS, ...[...wanted.current].filter(([, n]) => n > 0).map(([t]) => t)], []);
  const client = useRef<LinkClient | null>(null);

  const start = useCallback((target: Pc, code?: Uint8Array, onStatus?: (s: Status) => void) => {
    client.current?.stop();
    const id = identity.current;
    if (!id) return;
    const c = new LinkClient({
      socket,
      deviceId: id.deviceId,
      phone: id.phone,
      pc: target,
      code,
      name: deviceName,
      platform: Platform.OS,
      app: appName,
      cable: true,
      onStatus: (s) => {
        if (client.current !== c) return;
        setStatus(s);
        onStatus?.(s);
        if (s.state === "connected") {
          // Half the round trip is the best guess for when the PC read its clock.
          const sent = Date.now();
          c.call<{ now: number }>("pc.info")
            .then((info) => setClockOffset(info.now - (sent + Date.now()) / 2))
            .catch(() => {});
        }
      },
      onFrame: (f) => {
        if (client.current !== c || f.t !== "event" || !([...TOPICS, ...ON_DEMAND] as string[]).includes(f.topic)) return;
        setTopic(f.topic as Topic, f.data);
        if (f.topic === "deck.buttons") keepButtons(f.data as DeckButton[]);
      },
      onPaired: (paired) => {
        savePc(paired);
        setPc(paired);
      },
      onMoved: (moved) => {
        if (client.current !== c) return;
        savePc(moved);
        setPc(moved);
      },
    });
    client.current = c;
    c.subscribe(topics());
    c.start();
  }, [topics]);

  useEffect(() => {
    let live = true;
    DuriNative?.startRelay();
    (async () => {
      identity.current = await loadIdentity();
      const saved = await loadPc();
      if (saved) await restoreButtons();
      if (!live) return;
      setPc(saved);
      setReady(true);
      if (saved) start(saved);
    })();
    return () => {
      live = false;
      client.current?.stop();
    };
  }, [start]);

  // Back in the foreground: iOS will have dropped the socket meanwhile.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") client.current?.retryNow();
    });
    return () => sub.remove();
  }, []);

  // On Wi-Fi with a cable in: over to the cable. Where that didn't work (it is
  // another PC's), it rests a while.
  const host = status.state === "connected" ? status.host : null;
  const tried = useRef(0);
  useEffect(() => {
    if (host === CABLE) tried.current = 0;
    if (!DuriNative || !host || host === CABLE) return;
    const timer = setInterval(async () => {
      if (AppState.currentState !== "active" || Date.now() - tried.current < CABLE_REST) return;
      if (!(await DuriNative?.cableReady().catch(() => false))) return;
      tried.current = Date.now();
      client.current?.preferCable();
    }, CABLE_LOOK);
    return () => clearInterval(timer);
  }, [host]);

  const pair = useCallback(
    (offer: PairOffer) =>
      new Promise<string>((resolve, reject) => {
        const previous = pc;
        const target: Pc = { key: offer.pcKey, hosts: offer.hosts, port: offer.port, name: offer.name };
        let settled = false;
        const settle = (error: PairError | null) => {
          if (settled) return;
          settled = true;
          if (error === null) return resolve(offer.name);
          // Back to the PC it had, if any.
          if (previous) start(previous);
          else {
            client.current?.stop();
            client.current = null;
            setStatus({ state: "stopped" });
          }
          reject(error);
        };
        start(target, offer.code, (s) => {
          if (s.state === "connected") settle(null);
          else if (s.state === "failed") settle(s.reason === "pairing" || s.reason === "version" ? s.reason : "other");
          // Every address tried once: don't keep a pairing attempt going.
          else if (s.state === "offline") settle("unreachable");
        });
      }),
    [pc, start],
  );

  const forget = useCallback(async () => {
    client.current?.stop();
    client.current = null;
    await forgetPc();
    forgetButtons();
    clearTopics();
    setPc(null);
    setStatus({ state: "stopped" });
  }, []);

  const retryNow = useCallback(() => client.current?.retryNow(), []);

  const call = useCallback(
    ((method: Method, args?: unknown) => client.current?.call(method, args) ?? Promise.reject(new Error("offline"))) as Link["call"],
    [],
  );

  const want = useCallback(
    (topic: Topic) => {
      const m = wanted.current;
      m.set(topic, (m.get(topic) ?? 0) + 1);
      client.current?.subscribe(topics());
      let done = false;
      return () => {
        if (done) return;
        done = true;
        m.set(topic, Math.max(0, (m.get(topic) ?? 1) - 1));
        client.current?.subscribe(topics());
        if (!m.get(topic)) setTopic(topic, undefined);
      };
    },
    [topics],
  );

  const value = useMemo(
    () => ({ ready, pc, status, deviceName, pair, forget, retryNow, call, clockOffset, want }),
    [ready, pc, status, pair, forget, retryNow, call, clockOffset, want],
  );
  return <LinkContext.Provider value={value}>{children}</LinkContext.Provider>;
}

export function useLink(): Link {
  const link = useContext(LinkContext);
  if (!link) throw new Error("useLink outside LinkProvider");
  return link;
}
