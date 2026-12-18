/** The Deck's Sleep and Shut Down widgets (src-tauri/src/remote/pc_power.rs). Shut Down asks first. */
import * as Haptics from "expo-haptics";
import { CircleAlert, CircleCheck, Moon, Power } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AccessibilityInfo, Alert } from "react-native";
import { useLink } from "@/link/LinkProvider";
import { accents, tileStyles, type, useTile } from "@/theme";
import type { PowerKind, Size } from "./grid";
import { T } from "./T";
import { Tap } from "./Tap";

export const POWER_LOOKS = {
  sleep: { Icon: Moon, color: accents.sessions, action: "sleep" },
  shutdown: { Icon: Power, color: accents.stop, action: "shutDown" },
} as const;

/** An error's text, for the codes it can fail with; a Duri from before 2.1 doesn't know the method. */
const REASONS: Record<string, "offline" | "update" | "unsupported"> = { offline: "offline", unknownMethod: "update", unsupported: "unsupported" };
const SHOW_MS = 3500;

export function PowerTile({ kind, size, height }: { kind: PowerKind; size: Size; height: number }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const { call, status, pc } = useLink();
  const [result, setResult] = useState<{ text: string; failed: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const live = status.state === "connected";
  const { Icon, color, action } = POWER_LOOKS[kind];
  const name = t(`deck.widgets.${kind}`);

  const show = (text: string, failed: boolean) => {
    AccessibilityInfo.announceForAccessibility(text);
    if (timer.current) clearTimeout(timer.current);
    setResult({ text, failed });
    timer.current = setTimeout(() => setResult(null), SHOW_MS);
  };
  const send = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    call("pc.power", { action })
      .then(() => show(t(`deck.power.${kind}`), false))
      .catch((e: Error) => {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        show(t(`deck.power.${REASONS[e.message] ?? "failed"}`), true);
      });
  };
  const press = () => {
    if (kind === "sleep") return send();
    Alert.alert(t("deck.power.confirmTitle", { name: pc?.name }), t("deck.power.confirmText"), [
      { text: t("pc.cancel"), style: "cancel" },
      { text: name, style: "destructive", onPress: send },
    ], { cancelable: true });
  };

  const wide = size === "2x1";
  const side = Math.round(height * (size === "2x2" ? 0.3 : 0.34));
  const Shown = !result ? Icon : result.failed ? CircleAlert : CircleCheck;
  return (
    <Tap label={name} onPress={live ? press : undefined} style={[wide ? s.wide : s.center, !live && s.dim]}>
      <Shown size={side} color={tile.paint(result?.failed ? accents.stop : color)} />
      <T style={[size === "1x1" ? s.small : s.name, wide ? s.grow : s.middle]} numberOfLines={2} adjustsFontSizeToFit minimumFontScale={0.8}>
        {result?.text ?? name}
      </T>
    </Tap>
  );
}

const useS = tileStyles((tile) => ({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 8 },
  wide: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  dim: { opacity: 0.5 },
  grow: { flex: 1, minWidth: 0 },
  middle: { textAlign: "center" },
  small: { ...type.footnote, fontWeight: "600", color: tile.fg },
  name: { ...type.subhead, fontWeight: "600", color: tile.fg },
}));
