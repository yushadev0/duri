/**
 * Settings › Duri Mobile › USB Cable: what each kind of phone needs before
 * the cable works, and whether one is on it. Backend: src-tauri/src/remote/usb.rs
 * (Apple) and adb.rs (Android).
 */
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useTranslation } from "react-i18next";
import { updateSettings, useSettings } from "../lib/settings";
import { Row, Switch } from "./controls";
import styles from "./Settings.module.css";

type Tools = { state: "looking" | "missing" | "ready" } | { state: "downloading"; progress: number } | { state: "failed"; error: string };

export interface Usb {
  /** iPhones and iPads on the cable; null without Apple's service. */
  apple: number | null;
  android: {
    tools: Tools;
    packageBytes: number;
    phones: { name: string; state: "ready" | "unauthorized" | "offline" | "failed" }[];
  };
}

const APPLE_DEVICES = "https://apps.microsoft.com/detail/9NP83LWLPZ9K";
const ANDROID_TERMS = "https://developer.android.com/studio/terms";
const STEPS = ["developer", "debugging", "allow"] as const;

export function UsbCable({ usb }: { usb: Usb }) {
  const { t } = useTranslation();
  const on = useSettings().mobileUsbAndroid;
  const { tools, phones, packageBytes } = usb.android;
  const setOn = (v: boolean) => updateSettings({ mobileUsbAndroid: v });
  const size = `${Math.round(packageBytes / 1e6)} MB`;
  const asks = on && (tools.state === "missing" || tools.state === "failed" || tools.state === "downloading");

  return (
    <>
      <h2 className={styles.groupTitle}>{t("settings.mobile.usb.title")}</h2>
      <section className={styles.group}>
        <Row
          title={t("settings.mobile.usb.apple")}
          hint={usb.apple === null ? t("settings.mobile.usb.appleMissing") : usb.apple > 0 ? t("settings.mobile.usb.appleOn") : t("settings.mobile.usb.appleReady")}
        >
          {usb.apple === null && (
            <button type="button" className={styles.button} onClick={() => openUrl(APPLE_DEVICES).catch(() => {})}>
              {t("settings.mobile.usb.getApple")}
            </button>
          )}
        </Row>
        <Row title={t("settings.mobile.usb.android")} hint={t("settings.mobile.usb.androidHint")}>
          <Switch checked={on} onChange={setOn} label={t("settings.mobile.usb.android")} />
        </Row>
        {asks && (
          <div className={styles.notice}>
            <span className={styles.rowTitle}>{t(tools.state === "failed" ? "settings.mobile.usb.failed" : "settings.mobile.usb.needsAdb")}</span>
            <span className={`${styles.rowHint} tabular`} role="status">
              {tools.state === "downloading"
                ? t("settings.mobile.usb.downloading", { percent: Math.floor(tools.progress * 100) })
                : tools.state === "failed"
                  ? tools.error
                  : t("settings.mobile.usb.needsAdbText", { size })}
            </span>
            <div className={styles.noticeActions}>
              {tools.state === "downloading" ? (
                <button type="button" className={styles.button} onClick={() => invoke("remote_adb_cancel")}>
                  {t("settings.mobile.cancel")}
                </button>
              ) : (
                <>
                  <button type="button" className={styles.button} onClick={() => openUrl(ANDROID_TERMS).catch(() => {})}>
                    {t("settings.mobile.usb.terms")}
                  </button>
                  <button type="button" className={styles.button} onClick={() => setOn(false)}>
                    {t("settings.mobile.usb.notNow")}
                  </button>
                  <button type="button" className={styles.buttonPrimary} onClick={() => invoke("remote_adb_install")}>
                    {t(tools.state === "failed" ? "settings.mobile.usb.retry" : "settings.mobile.usb.download")}
                  </button>
                </>
              )}
            </div>
          </div>
        )}
        {on && tools.state === "ready" && phones.map((p, i) => <Row key={i} title={p.name} hint={t(`settings.mobile.usb.phone.${p.state}`)} />)}
        {on && tools.state === "ready" && !phones.length && (
          <div className={styles.notice}>
            <span className={styles.rowTitle}>{t("settings.mobile.usb.guide")}</span>
            <ol className={styles.guide}>
              {STEPS.map((s) => (
                <li key={s}>{t(`settings.mobile.usb.steps.${s}`)}</li>
              ))}
            </ol>
            <span className={styles.rowHint}>{t("settings.mobile.usb.guideSafety")}</span>
          </div>
        )}
      </section>
      <p className={styles.paneNote}>{t("settings.mobile.usb.note")}</p>
    </>
  );
}
