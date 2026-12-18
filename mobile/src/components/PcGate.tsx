/**
 * Shows `children` when there's something from the PC to show; otherwise
 * says why not and what to do (pair, wait, try again).
 */
import { router } from "expo-router";
import { CircleAlert, Monitor, QrCode, WifiOff } from "lucide-react-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator } from "react-native";
import { Button, Empty, IslandTile } from "@/components/ui";
import { useLink } from "@/link/LinkProvider";
import { useTile } from "@/theme";

/** `has`: the screen already holds data from the PC (shown, dimmed, while offline). */
export function PcGate({ has, children }: { has: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  const tile = useTile();
  const { ready, pc, status, retryNow } = useLink();
  if (!ready) return null;
  if (!pc) {
    return (
      <Empty icon={<IslandTile><QrCode size={30} color={tile.fg} /></IslandTile>} title={t("deck.unpairedTitle")} text={t("deck.unpairedText")}>
        <Button title={t("deck.pair")} onPress={() => router.push("/pair")} />
      </Empty>
    );
  }
  if (status.state === "failed") {
    return (
      <Empty icon={<IslandTile><CircleAlert size={30} color={tile.accents.stop} /></IslandTile>} title={pc.name} text={t(`pc.failed.${status.reason}`)}>
        <Button title={t("pc.pairAgain")} onPress={() => router.push("/pair")} />
      </Empty>
    );
  }
  if (status.state === "connected" || has) return <>{children}</>;
  if (status.state === "offline") {
    return (
      <Empty
        icon={<IslandTile><WifiOff size={30} color={tile.fg2} /></IslandTile>}
        title={t("gate.offlineTitle", { name: pc.name })}
        text={status.reason === "disabled" ? t("pc.disabled") : t("gate.offlineText")}
      >
        <Button title={t("pc.retryNow")} variant="tinted" onPress={retryNow} />
      </Empty>
    );
  }
  return (
    <Empty icon={<IslandTile><Monitor size={30} color={tile.fg} /></IslandTile>} title={t("gate.connecting", { name: pc.name })} text={t("pc.network")}>
      <ActivityIndicator />
    </Empty>
  );
}
