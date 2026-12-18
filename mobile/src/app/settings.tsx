import type { Status } from "@duri/protocol";
import Constants from "expo-constants";
import { router } from "expo-router";
import { ChevronRight, Monitor } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Alert, Linking, Platform, View } from "react-native";
import { useAppearance } from "@/appearance";
import { Dot, Row, RowIcon, Section, Separator, SwitchRow } from "@/components/ui";
import { Screen } from "@/components/Screen";
import { updateDeckSettings, useDeckSettings } from "@/deck/settings";
import { startEditing } from "@/deck/store";
import { IdleSettingsSection } from "@/idle/IdleSettingsSection";
import { useLink } from "@/link/LinkProvider";
import { accents, useColors } from "@/theme";

const PRIVACY = "https://github.com/yushadev0/duri/blob/main/docs/";
const openLink = (url: string) => void Linking.openURL(url).catch(() => {});

/** Seconds until the next try, counting down. */
function useCountdown(status: Status) {
  const [now, setNow] = useState(Date.now());
  const [since, setSince] = useState(Date.now());
  useEffect(() => {
    setSince(Date.now());
    if (status.state !== "offline") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [status]);
  return status.state === "offline" ? Math.max(0, Math.ceil((status.retryIn - (now - since)) / 1000)) : 0;
}

export default function SettingsScreen() {
  const { t, i18n } = useTranslation();
  const c = useColors();
  const { pc, status, deviceName, forget, retryNow } = useLink();
  const { app, idle } = useAppearance();
  const { awake } = useDeckSettings();
  const seconds = useCountdown(status);

  let detail: string;
  let dot = c.secondaryLabel;
  switch (status.state) {
    case "connected":
      detail = `${t("pc.connected")} · ${status.host}`;
      dot = accents.go;
      break;
    case "connecting":
      detail = t("pc.connecting");
      dot = accents.timer;
      break;
    case "offline":
      detail = `${status.reason === "disabled" ? t("pc.disabled") : t("pc.offline")} · ${t("pc.retrying", { seconds })}`;
      dot = accents.stop;
      break;
    case "failed":
      detail = t(`pc.failed.${status.reason}`);
      dot = accents.stop;
      break;
    default:
      detail = pc ? t("pc.connecting") : t("pc.notPaired");
  }

  const confirmForget = () =>
    Alert.alert(t("pc.forgetTitle", { name: pc?.name }), t("pc.forgetText"), [
      { text: t("pc.cancel"), style: "cancel" },
      { text: t("pc.forget"), style: "destructive", onPress: () => forget() },
    ]);

  return (
    <Screen>
      {/* iOS's navigation bar reaches over the content, as on the add sheet. */}
      {Platform.OS === "ios" && <View style={{ height: 70 }} />}
      <Section title={t("pc.thisPc")} footer={t("pc.network")}>
        <Row
          title={pc?.name ?? t("pc.notPaired")}
          detail={pc ? detail : undefined}
          accessibilityLabel={pc ? `${pc.name}, ${detail}` : undefined}
          leading={
            <RowIcon>
              <Monitor size={20} color={c.label as string} />
            </RowIcon>
          }
          trailing={pc ? status.state === "connecting" ? <ActivityIndicator /> : <Dot color={dot} /> : undefined}
        />
        {pc && status.state === "offline" && (
          <>
            <Separator />
            <Row title={t("pc.retryNow")} tone={c.brand} onPress={retryNow} />
          </>
        )}
        <Separator />
        <Row title={pc ? t("pc.pairAgain") : t("pc.pair")} tone={c.brand} onPress={() => router.push("/pair")} />
        {pc && (
          <>
            <Separator />
            <Row title={t("pc.forget")} tone={c.destructive} onPress={confirmForget} />
          </>
        )}
      </Section>

      {pc && (
        <Section title={t("deck.title")}>
          <Row
            title={t("deck.edit")}
            detail={t("deck.editHint")}
            tone={c.brand}
            onPress={() => {
              startEditing();
              router.back();
            }}
          />
          <Separator />
          <SwitchRow title={t("deckSettings.awake")} detail={t("deckSettings.awakeHint")} value={awake} onChange={(on) => updateDeckSettings({ awake: on })} />
        </Section>
      )}

      <Section title={t("appearance.title")}>
        <Row
          title={t("appearance.theme")}
          detail={idle === "same" ? t(`themes.names.${app}`) : `${t(`themes.names.${app}`)} · ${t("themes.idle")}: ${t(`themes.names.${idle}`)}`}
          onPress={() => router.push("/themes")}
          trailing={<ChevronRight size={20} color={c.secondaryLabel as string} />}
        />
      </Section>

      <IdleSettingsSection />

      <Section title={t("pc.about")}>
        <Row title={t("pc.version", { version: Constants.expoConfig?.version ?? "" })} detail={t("pc.device", { name: deviceName })} />
        <Separator />
        <Row title={t("welcome.again")} tone={c.brand} onPress={() => router.push("/welcome")} />
        <Separator />
        <Row title={t("pc.privacy")} tone={c.brand} onPress={() => openLink(PRIVACY + (i18n.language.startsWith("tr") ? "PRIVACY.tr.md" : "PRIVACY.md"))} />
        <Separator />
        <Row title={t("pc.weatherBy")} detail={t("pc.weatherCredit")} tone={c.brand} onPress={() => openLink("https://open-meteo.com/")} />
      </Section>
    </Screen>
  );
}
