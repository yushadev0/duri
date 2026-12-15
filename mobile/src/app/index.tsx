/**
 * The Deck, the app's one home: a grid of widgets to arrange (deck/), and
 * the ways to Idle and Settings. Those stay outside the grid: Settings has
 * to be reachable whatever is on the Deck, and while the PC is off.
 */
import { router, useFocusEffect } from "expo-router";
import { Moon, Plus, Settings, type LucideIcon } from "lucide-react-native";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { BackHandler, Pressable, StyleSheet, Text, View } from "react-native";
import { PcGate } from "@/components/PcGate";
import { Screen } from "@/components/Screen";
import { DeckGrid } from "@/deck/DeckGrid";
import { FlipLayer } from "@/deck/FlipCard";
import { stopEditing, useDeck } from "@/deck/store";
import { type, useColors } from "@/theme";

export default function Deck() {
  const { t } = useTranslation();
  const c = useColors();
  const { editing, flip } = useDeck();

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
      {/* Behind an open card, nothing for a screen reader to land on. */}
      <View style={s.fill} importantForAccessibility={flip ? "no-hide-descendants" : "auto"} accessibilityElementsHidden={!!flip}>
        <Screen title={t("deck.title")} action={actions} scroll={false}>
          {/* The clock and the weather work without the PC; its own tiles dim. */}
          <PcGate has>
            <View style={s.grid}>
              <DeckGrid />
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
});
