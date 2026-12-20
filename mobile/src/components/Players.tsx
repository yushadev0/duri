/**
 * Which player Duri shows: the one Windows picks, or one the person pinned.
 * The PC keeps the pin (src-tauri/src/apps/music.rs), so the island, the Deck
 * and Idle always show the same player.
 */
import { playerChoices, sourceName, type MusicState } from "@duri/protocol";
import { ChevronDown, Pin } from "lucide-react-native";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Choice, Note } from "@/deck/Choice";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { tileStyles, type, useTile } from "@/theme";

/** The rows, for the back of the Deck's Music widget and for the sheet below. */
export function PlayerChoices({ onDone }: { onDone?(): void }) {
  const { t } = useTranslation();
  const { call, status } = useLink();
  const state = useTopic("music.state");
  if (!state || status.state !== "connected") return <Note>{t("music.player.offline")}</Note>;
  const pick = (sourceAppId: string | null) => {
    call("music.select", { sourceAppId }).catch(() => {});
    onDone?.();
  };
  return (
    <>
      {/* A PC before Duri 2.2 doesn't say what is pinned: then nothing is marked. */}
      <Choice title={t("music.player.auto")} detail={t("music.player.autoDetail")} on={state.pinned === null} onPress={() => pick(null)} />
      {playerChoices(state).map(({ key, open }) => (
        <Choice key={key} title={sourceName(key)} detail={open ? undefined : t("music.player.closed")} on={key === state.pinned} Mark={Pin} onPress={() => pick(key)} />
      ))}
      <Note>{t("music.player.hint")}</Note>
    </>
  );
}

/** The player's name, with a pin when it is pinned; tapped, it opens the sheet. */
export function PlayerButton({ state, onPress, disabled, color, fill, height = 28 }: { state: MusicState; onPress(): void; disabled: boolean; color: string; fill: string; height?: number }) {
  const { t } = useTranslation();
  const name = state.sourceAppId ? sourceName(state.sourceAppId) : t("music.player.auto");
  const pinned = !!state.pinned && state.pinned === state.sourceAppId;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={t(pinned ? "music.player.pinned" : "music.source", { name })}
      accessibilityHint={t("music.chooseSource")}
      hitSlop={height < 44 ? 8 : 0}
      style={({ pressed }) => [s.button, { minHeight: height, borderRadius: height / 2, backgroundColor: fill, opacity: pressed ? 0.6 : 1 }]}
    >
      {pinned && <Pin size={13} color={color} fill={color} />}
      <Text style={[type.footnote, { color }]} numberOfLines={1} maxFontSizeMultiplier={1.5}>
        {name}
      </Text>
      <ChevronDown size={14} color={color} />
    </Pressable>
  );
}

/** Over the whole screen. Not a Modal: Idle's Night Mode tint has to cover it too. */
export function PlayerSheet({ onClose }: { onClose(): void }) {
  const { t } = useTranslation();
  const sheet = useSheet();
  const tile = useTile();
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose]);
  return (
    <View style={s.over} accessibilityViewIsModal onAccessibilityEscape={onClose}>
      <Pressable style={s.behind} onPress={onClose} accessibilityRole="button" accessibilityLabel={t("pc.cancel")} />
      <View style={sheet.card}>
        <Text style={sheet.title} accessibilityRole="header" maxFontSizeMultiplier={1.5}>
          {t("music.chooseSource")}
        </Text>
        <ScrollView style={s.list} indicatorStyle={tile.dark ? "white" : "black"}>
          <PlayerChoices onDone={onClose} />
        </ScrollView>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  button: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, maxWidth: 240 },
  over: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", padding: 24 },
  behind: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(0,0,0,0.5)" },
  list: { flexGrow: 0 },
});

const useSheet = tileStyles((tile) => ({
  card: { width: "100%", maxWidth: 380, maxHeight: "86%", borderRadius: 26, paddingTop: 18, paddingBottom: 8, backgroundColor: tile.solid, overflow: "hidden" },
  title: { ...type.headline, color: tile.fg, paddingHorizontal: 18, paddingBottom: 8 },
}));
