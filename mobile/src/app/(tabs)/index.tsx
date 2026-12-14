import { router } from "expo-router";
import { LayoutGrid, Moon } from "lucide-react-native";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { PcGate } from "@/components/PcGate";
import { Screen } from "@/components/Screen";
import { VolumeTile } from "@/components/VolumeControl";
import { useTopic } from "@/link/topics";
import { accents, type, useColors } from "@/theme";

export default function Deck() {
  const { t } = useTranslation();
  const c = useColors();
  const volume = useTopic("volume");
  const idle = (
    <Pressable
      onPress={() => router.push("/idle")}
      accessibilityRole="button"
      accessibilityLabel={t("deck.idle")}
      hitSlop={8}
      style={({ pressed }) => [s.idle, { backgroundColor: c.fill, opacity: pressed ? 0.6 : 1 }]}
    >
      <Moon size={20} color={c.brand} />
    </Pressable>
  );
  return (
    <Screen title={t("tabs.deck")} action={idle} scroll={!!volume}>
      <PcGate has={!!volume}>
        <View style={s.body}>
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
  idle: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  body: { padding: 20, gap: 28 },
  soon: { flexDirection: "row", gap: 14, maxWidth: 560, width: "100%", alignSelf: "center", paddingHorizontal: 4 },
  soonText: { flex: 1, gap: 4 },
});
