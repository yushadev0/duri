/**
 * Scan the QR in Duri's Settings › Duri Mobile, then pair. The camera asks
 * for permission only here, when the person chose to pair.
 */
import { parsePairUrl, type PairOffer } from "@duri/protocol";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Camera, Check, CircleAlert } from "lucide-react-native";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Linking, StyleSheet, Text, View } from "react-native";
import { Button, Empty, IslandTile } from "@/components/ui";
import { useLink, type PairError } from "@/link/LinkProvider";
import { island, type, useColors, useTile } from "@/theme";

type Step = { step: "scan"; wrongCode: boolean } | { step: "pairing"; name: string } | { step: "done"; name: string } | { step: "error"; error: PairError };

export default function Pair() {
  const { t } = useTranslation();
  const c = useColors();
  const tile = useTile();
  const { pair } = useLink();
  const [permission, requestPermission] = useCameraPermissions();
  const [step, setStep] = useState<Step>({ step: "scan", wrongCode: false });
  // The camera reports the same code many times a second: act on it once.
  const busy = useRef(false);

  const onScanned = (data: string) => {
    if (busy.current || step.step !== "scan") return;
    const offer: PairOffer | null = parsePairUrl(data);
    if (!offer) {
      if (!step.wrongCode) setStep({ step: "scan", wrongCode: true });
      return;
    }
    busy.current = true;
    setStep({ step: "pairing", name: offer.name });
    pair(offer)
      .then((name) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        setStep({ step: "done", name });
      })
      .catch((error: PairError) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setStep({ step: "error", error });
      })
      .finally(() => {
        busy.current = false;
      });
  };

  const page = (children: React.ReactNode) => <View style={[s.fill, { backgroundColor: c.background }]}>{children}</View>;

  if (step.step === "done") {
    return page(
      <Empty
        icon={
          <IslandTile>
            <Check size={34} color={tile.accents.go} />
          </IslandTile>
        }
        title={t("pair.paired", { name: step.name })}
        text={t("pair.pairedText")}
      >
        <Button title={t("pair.done")} onPress={() => router.back()} />
      </Empty>,
    );
  }

  if (step.step === "error") {
    return page(
      <Empty
        icon={
          <IslandTile>
            <CircleAlert size={34} color={tile.accents.stop} />
          </IslandTile>
        }
        title={t("pair.title")}
        text={t(`pair.errors.${step.error}`)}
      >
        <Button title={t("pair.tryAgain")} onPress={() => setStep({ step: "scan", wrongCode: false })} />
        <Button title={t("pair.close")} variant="plain" onPress={() => router.back()} />
      </Empty>,
    );
  }

  if (!permission) return page(<ActivityIndicator style={s.fill} />);

  if (!permission.granted) {
    const denied = !permission.canAskAgain;
    return page(
      <Empty
        icon={
          <IslandTile>
            <Camera size={30} color={tile.fg} />
          </IslandTile>
        }
        title={t("pair.cameraTitle")}
        text={denied ? t("pair.cameraDenied") : t("pair.cameraText")}
      >
        <Button title={denied ? t("pair.openSettings") : t("pair.allow")} onPress={() => (denied ? Linking.openSettings() : requestPermission())} />
      </Empty>,
    );
  }

  return (
    <View style={[s.fill, { backgroundColor: "#000" }]}>
      {step.step === "scan" && (
        <CameraView style={s.fill} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={(r) => onScanned(r.data)} />
      )}
      <View style={s.overlay} pointerEvents="none">
        <View style={s.frame} />
      </View>
      <View style={s.caption} accessibilityLiveRegion="polite">
        {step.step === "pairing" ? (
          <View style={s.pairing}>
            <ActivityIndicator color={island.fg} />
            <Text style={[type.headline, s.text]}>{t("pair.pairing", { name: step.name })}</Text>
          </View>
        ) : (
          <Text style={[type.body, s.text]}>{step.wrongCode ? t("pair.notDuri") : t("pair.scanHint")}</Text>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  overlay: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  frame: { width: 240, height: 240, borderRadius: 28, borderWidth: 3, borderColor: "rgba(255,255,255,0.85)" },
  caption: { position: "absolute", left: 24, right: 24, bottom: 48, padding: 16, borderRadius: 16, backgroundColor: "rgba(0,0,0,0.72)" },
  pairing: { flexDirection: "row", alignItems: "center", gap: 12 },
  text: { color: island.fg, textAlign: "center", flexShrink: 1 },
});
