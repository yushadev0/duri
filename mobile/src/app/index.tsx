/**
 * The Deck, the app's one home: a grid of widgets to arrange (deck/), and
 * the ways to Idle and Settings. Those stay outside the grid: Settings has
 * to be reachable whatever is on the Deck, and while the PC is off.
 */
import { useKeepAwake } from "expo-keep-awake";
import { router, useFocusEffect, useIsFocused } from "expo-router";
import { Moon, Plus, Settings, type LucideIcon } from "lucide-react-native";
import { useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import { PcGate } from "@/components/PcGate";
import { Scenery } from "@/components/Scenery";
import { Screen } from "@/components/Screen";
import { DeckGrid } from "@/deck/DeckGrid";
import { FlipLayer } from "@/deck/FlipCard";
import { updateDeckSettings, useDeckSettings } from "@/deck/settings";
import { stopEditing, useDeck } from "@/deck/store";
import { useLink } from "@/link/LinkProvider";
import { type, useColors } from "@/theme";

/** Keeps the screen on while it is rendered. */
function Awake() {
  useKeepAwake();
  return null;
}

export default function Deck() {
  const { t } = useTranslation();
  const c = useColors();
  const { editing, flip } = useDeck();
  const { awake, ready: read, welcomed, tip } = useDeckSettings();
  const { ready, pc, status } = useLink();
  const focused = useIsFocused();

  // The first launch. Whoever paired before the tour existed knows the app.
  const isNew = read && ready && !pc && !welcomed;
  useEffect(() => {
    if (isNew) router.push("/welcome");
  }, [isNew]);
  // Found by themselves: no need to say it.
  useEffect(() => {
    if (tip && editing) updateDeckSettings({ tip: false });
  }, [tip, editing]);

  // Android's back leaves editing first.
  useFocusEffect(
    useCallback(() => {
      if (!editing) return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        stopEditing();
        return true;
      });
      return () => sub.remove();
    }, [editing]),
  );

  const open = (href: "/idle" | "/settings" | "/add-widget", label: string, Icon: LucideIcon) => (
    <Pressable
      onPress={() => router.push(href)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [s.action, { backgroundColor: c.fill, opacity: pressed ? 0.6 : 1 }]}
    >
      <Icon size={20} color={c.brand} />
    </Pressable>
  );
  const actions = editing ? (
    <View style={s.actions}>
      {open("/add-widget", t("deck.add"), Plus)}
      <Pressable onPress={stopEditing} accessibilityRole="button" style={({ pressed }) => [s.done, { backgroundColor: c.brand, opacity: pressed ? 0.7 : 1 }]}>
        <Text style={[type.headline, { color: c.onBrand }]} maxFontSizeMultiplier={1.4}>
          {t("deck.done")}
        </Text>
      </Pressable>
    </View>
  ) : (
    <View style={s.actions}>
      {open("/idle", t("deck.idle"), Moon)}
      {open("/settings", t("pc.title"), Settings)}
    </View>
  );
  return (
    <View style={s.fill}>
      {/* Without the PC there is little to look at: the phone may sleep. */}
      {awake && focused && status.state === "connected" && <Awake />}
      {/* Behind an open card, nothing for a screen reader to land on. */}
      <View style={s.fill} importantForAccessibility={flip ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={!!flip}>
        <Screen title={t("deck.title")} action={actions} scroll={false} behind={<Scenery place="app" still={!focused} dim={!pc || status.state === "failed"} />}>
          {/* The clock and the weather work without the PC; its own tiles dim. */}
          <PcGate has>
            <View style={s.grid}>
              <DeckGrid />
              {tip && !editing && pc && (
                <View style={[s.tip, { backgroundColor: c.surface }]}>
                  <Text style={[type.subhead, s.tipText, { color: c.label }]}>{t("welcome.tip")}</Text>
                  <Pressable onPress={() => updateDeckSettings({ tip: false })} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [s.tipClose, pressed && { opacity: 0.5 }]}>
                    <Text style={[type.headline, { color: c.brand }]}>{t("welcome.gotIt")}</Text>
                  </Pressable>
                </View>
              )}
            </View>
          </PcGate>
        </Screen>
      </View>
      <FlipLayer />
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  actions: { flexDirection: "row", gap: 12 },
  action: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  done: { minHeight: 44, borderRadius: 22, paddingHorizontal: 18, alignItems: "center", justifyContent: "center" },
  grid: { flex: 1, paddingTop: 16 },
  // Over the grid, so its tiles keep their places.
  tip: { position: "absolute", left: 16, right: 16, bottom: 36, maxWidth: 480, flexDirection: "row", alignItems: "center", gap: 12, paddingLeft: 16, paddingRight: 8, paddingVertical: 8, borderRadius: 18, borderCurve: "continuous", shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  tipText: { flex: 1 },
  tipClose: { minHeight: 44, justifyContent: "center", paddingHorizontal: 10 },
});
