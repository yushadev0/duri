/**
 * The Deck, the app's one home: tiles for the PC, and the ways to Idle and
 * Settings. The editable grid of widgets comes next (docs/MOBILE.md › Deck).
 */
import { router } from "expo-router";
import { LayoutGrid, Moon, Settings, type LucideIcon } from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { MusicTile } from "@/components/MusicTile";
import { PcGate } from "@/components/PcGate";
import { Screen } from "@/components/Screen";
import { VolumeTile } from "@/components/VolumeControl";
import { useTopic } from "@/link/topics";
import { accents, type, useColors } from "@/theme";

export default function Deck() {
  const { t } = useTranslation();
  const c = useColors();
  const volume = useTopic("volume");
  const open = (href: "/idle" | "/settings", label: string, Icon: LucideIcon) => (
    <Pressable
      onPress={() => router.push(href)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [s.action, { backgroundColor: c.fill, opacity: pressed ? 0.6 : 1 }]}
    >
      <Icon size={20} color={c.brand} />
    </Pressable>
  );
  // Outside the grid to come: Settings has to stay reachable whatever is on the Deck, and while the PC is off.
  const actions = (
    <View style={s.actions}>
      {open("/idle", t("deck.idle"), Moon)}
      {open("/settings", t("pc.title"), Settings)}
    </View>
  );
  return (
    <Screen title={t("deck.title")} action={actions} scroll={!!volume}>
      <PcGate has={!!volume}>
        <View style={s.body}>
          <MusicTile />
          <VolumeTile />
          {/* The deck's buttons arrive in phase 2; until then, say so. */}
          <View style={s.soon}>
            <LayoutGrid size={22} color={accents.convert} />
            <View style={s.soonText}>
              <Text style={[type.headline, { color: c.label }]}>{t("deck.emptyTitle")}</Text>
              <Text style={[type.subhead, { color: c.secondaryLabel }]}>{t("deck.emptyText")}</Text>
            </View>
          </View>
        </View>
      </PcGate>
    </Screen>
  );
}

const s = StyleSheet.create({
  actions: { flexDirection: "row", gap: 12 },
  action: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  body: { padding: 20, gap: 20 },
  soon: { flexDirection: "row", gap: 14, maxWidth: 560, width: "100%", alignSelf: "center", paddingHorizontal: 4 },
  soonText: { flex: 1, gap: 4 },
});
