/**
 * The app's one connection to the paired PC, for every screen: its status,
 * pairing, forgetting. Wraps LinkClient from packages/protocol.
 */
import { LinkClient, type PairOffer, type Pc, type SocketLike, type Status } from "@duri/protocol";
import Constants from "expo-constants";
import * as Device from "expo-device";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Platform } from "react-native";
import { forgetPc, loadIdentity, loadPc, savePc, type Identity } from "./store";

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
}

const LinkContext = createContext<Link | null>(null);

export const deviceName = Device.modelName ?? Device.deviceName ?? (Platform.OS === "ios" ? "iPhone" : "Android");
const appName = `Duri Mobile ${Constants.expoConfig?.version ?? ""}`.trim();
const socket = (url: string) => new WebSocket(url) as unknown as SocketLike;

export function LinkProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [pc, setPc] = useState<Pc | null>(null);
  const [status, setStatus] = useState<Status>({ state: "stopped" });
  const identity = useRef<Identity | null>(null);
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
      onStatus: (s) => {
        if (client.current !== c) return;
        setStatus(s);
        onStatus?.(s);
      },
      onPaired: (paired) => {
        savePc(paired);
        setPc(paired);
      },
    });
    client.current = c;
    c.start();
  }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      identity.current = await loadIdentity();
      const saved = await loadPc();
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
    setPc(null);
    setStatus({ state: "stopped" });
  }, []);

  const retryNow = useCallback(() => client.current?.retryNow(), []);

  const value = useMemo(() => ({ ready, pc, status, deviceName, pair, forget, retryNow }), [ready, pc, status, pair, forget, retryNow]);
  return <LinkContext.Provider value={value}>{children}</LinkContext.Provider>;
}

export function useLink(): Link {
  const link = useContext(LinkContext);
  if (!link) throw new Error("useLink outside LinkProvider");
  return link;
}
