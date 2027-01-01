/**
 * Settings › Duri Mobile: turn the LAN server on, pair a phone with a QR
 * code, see and remove paired devices. Backend: src-tauri/src/remote/.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Check, Smartphone } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { updateSettings, useSettings } from "../lib/settings";
import { useNow } from "../lib/useNow";
import { Row, Switch } from "./controls";
import { DeckButtons } from "./DeckButtons";
import { UsbCable, type Usb } from "./UsbCable";
import styles from "./Settings.module.css";

interface Device {
  id: string;
  name: string;
  platform: string;
  pairedAt: number;
  lastSeen: number;
  connected: boolean;
  cable: boolean;
}

interface Snapshot {
  enabled: boolean;
  listening: boolean;
  error: string | null;
  port: number;
  pcName: string;
  devices: Device[];
  pairing: { url: string; svg: string; expiresAt: number; hosts: string[] } | null;
  justPaired: string | null;
  usb: Usb;
}

function useRemote(): Snapshot | null {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  useEffect(() => {
    invoke<Snapshot>("remote_get").then(setSnap).catch(() => {});
    const un = listen<Snapshot>("remote://changed", (e) => setSnap(e.payload));
    return () => {
      un.then((f) => f());
    };
  }, []);
  return snap;
}

/** "5 minutes ago", "yesterday", in the interface language. */
function useAgo() {
  const { i18n } = useTranslation();
  return (ms: number, now: number) => {
    const rtf = new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" });
    const s = Math.round((ms - now) / 1000);
    if (s > -60) return rtf.format(0, "second");
    if (s > -3600) return rtf.format(Math.round(s / 60), "minute");
    if (s > -86400) return rtf.format(Math.round(s / 3600), "hour");
    return rtf.format(Math.round(s / 86400), "day");
  };
}

function Pairing({ snap }: { snap: Snapshot }) {
  const { t } = useTranslation();
  const pairing = snap.pairing;
  const now = useNow(!!pairing, 1000);
  const [error, setError] = useState<string | null>(null);

  if (snap.justPaired) {
    return (
      <div className={styles.row}>
        <span className={styles.paired} aria-hidden>
          <Check size={16} />
        </span>
        <div className={styles.rowText}>
          <span className={styles.rowTitle}>{t("settings.mobile.paired", { name: snap.justPaired })}</span>
          <span className={styles.rowHint}>{t("settings.mobile.pairedHint")}</span>
        </div>
        <button type="button" className={styles.button} onClick={() => invoke("remote_pair_cancel")}>
          {t("settings.mobile.done")}
        </button>
      </div>
    );
  }

  if (!pairing) {
    return (
      <Row title={t("settings.mobile.pairTitle")} hint={error ? t(`settings.mobile.errors.${error}`, t("settings.mobile.errors.other")) : t("settings.mobile.pairHint")}>
        <button
          type="button"
          className={styles.buttonPrimary}
          disabled={!snap.listening}
          onClick={() => {
            setError(null);
            invoke("remote_pair_start").catch((e) => setError(String(e)));
          }}
        >
          {t("settings.mobile.pair")}
        </button>
      </Row>
    );
  }

  const left = Math.max(0, Math.round((pairing.expiresAt - now) / 1000));
  return (
    <div className={styles.pairing}>
      {/* Our own SVG, made by the qrcode crate from the pairing link. */}
      <div className={styles.qr} role="img" aria-label={t("settings.mobile.qrLabel")} dangerouslySetInnerHTML={{ __html: pairing.svg }} />
      <div className={styles.pairingText}>
        <span className={styles.rowTitle}>{t("settings.mobile.scanTitle")}</span>
        <span className={styles.rowHint}>{t("settings.mobile.scanHint")}</span>
        <span className={`${styles.rowHint} tabular`} aria-live="off">
          {t("settings.mobile.expires", { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` })}
        </span>
        <span className={styles.rowHint}>{t("settings.mobile.address", { hosts: pairing.hosts.join(", "), port: snap.port })}</span>
        <div className={styles.noticeActions}>
          <button type="button" className={styles.button} onClick={() => invoke("remote_pair_cancel")}>
            {t("settings.mobile.cancel")}
          </button>
          <button type="button" className={styles.button} onClick={() => invoke("remote_pair_start")}>
            {t("settings.mobile.newCode")}
          </button>
        </div>
      </div>
    </div>
  );
}

function DeviceRow({ device, now }: { device: Device; now: number }) {
  const { t } = useTranslation();
  const ago = useAgo();
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (!confirm) return;
    const timer = setTimeout(() => setConfirm(false), 4000);
    return () => clearTimeout(timer);
  }, [confirm]);
  const hint = device.connected ? t(device.cable ? "settings.mobile.connectedCable" : "settings.mobile.connected") : t("settings.mobile.lastSeen", { when: ago(device.lastSeen, now) });
  return (
    <Row
      icon={
        <span
          className={styles.appIcon}
          style={{ "--tone": device.connected ? "var(--accent-go)" : "var(--island-fg-2)" } as CSSProperties}
          aria-hidden
        >
          <Smartphone size={16} />
        </span>
      }
      title={device.name}
      hint={hint}
    >
      <button
        type="button"
        className={confirm ? styles.buttonDanger : styles.button}
        onClick={() => (confirm ? invoke("remote_remove", { id: device.id }) : setConfirm(true))}
      >
        {confirm ? t("settings.mobile.removeConfirm") : t("settings.mobile.remove")}
      </button>
    </Row>
  );
}

/**
 * The FPS widget's helper: a scheduled task with administrator rights, made
 * the first time a phone's FPS widget is allowed (src-tauri/src/remote/fps.rs).
 * Removing it asks Windows once; the next FPS widget asks again.
 */
function FpsHelper() {
  const { t } = useTranslation();
  const [there, setThere] = useState<boolean | null>(null);
  const [state, setState] = useState<"idle" | "removing" | "declined" | "failed">("idle");
  useEffect(() => {
    invoke<boolean>("fps_task_get").then(setThere, () => setThere(false));
  }, []);
  if (there === null) return null;
  const remove = () => {
    setState("removing");
    invoke("fps_task_remove").then(
      () => {
        setThere(false);
        setState("idle");
      },
      (e) => setState(String(e) === "declined" ? "declined" : "failed"),
    );
  };
  const hint = state === "declined" ? t("settings.mobile.fps.declined") : state === "failed" ? t("settings.mobile.fps.failed") : there ? t("settings.mobile.fps.on") : t("settings.mobile.fps.off");
  return (
    <>
      <h2 className={styles.groupTitle}>{t("settings.mobile.fps.title")}</h2>
      <section className={styles.group}>
        <Row title={t("settings.mobile.fps.helper")} hint={hint}>
          {there && (
            <button type="button" className={styles.button} disabled={state === "removing"} onClick={remove}>
              {t("settings.mobile.fps.remove")}
            </button>
          )}
        </Row>
      </section>
    </>
  );
}

export function MobilePane() {
  const { t } = useTranslation();
  const settings = useSettings();
  const snap = useRemote();
  const now = useNow(true, 30_000);
  const on = settings.mobileRemote;
  const error = snap?.error;

  return (
    <>
      <p className={styles.paneHint}>{t("settings.mobile.intro")}</p>
      <section className={styles.group}>
        <Row
          title={t("settings.mobile.enable")}
          hint={error ? t(`settings.mobile.errors.${error}`, { defaultValue: error, port: snap?.port }) : t("settings.mobile.enableHint")}
        >
          <Switch checked={on} onChange={(v) => updateSettings({ mobileRemote: v })} label={t("settings.mobile.enable")} />
        </Row>
        {on && snap && !error && <Pairing snap={snap} />}
      </section>
      {on && <p className={styles.paneNote}>{t("settings.mobile.firewall")}</p>}

      <h2 className={styles.groupTitle}>{t("settings.mobile.devices")}</h2>
      <section className={styles.group}>
        {snap?.devices.length ? (
          snap.devices.map((d) => <DeviceRow key={d.id} device={d} now={now} />)
        ) : (
          <Row title={t("settings.mobile.noDevices")} hint={t("settings.mobile.noDevicesHint")} />
        )}
      </section>
      <p className={styles.paneNote}>{t("settings.mobile.privacy")}</p>

      {on && snap && <UsbCable usb={snap.usb} />}

      <FpsHelper />

      <DeckButtons />
    </>
  );
}
