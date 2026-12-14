import { router } from "expo-router";
import { LayoutGrid, Moon, QrCode } from "lucide-react-native";
import { Pressable } from "react-native";
import { useTranslation } from "react-i18next";
import { Button, Empty, IslandTile } from "@/components/ui";
import { Screen } from "@/components/Screen";
import { useLink } from "@/link/LinkProvider";
import { accents, island, useColors } from "@/theme";

export default function Deck() {
  const { t } = useTranslation();
  const { ready, pc } = useLink();
  const c = useColors();
  const idle = (
    <Pressable
      onPress={() => router.push("/idle")}
      accessibilityRole="button"
      accessibilityLabel={t("deck.idle")}
      hitSlop={8}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: c.fill, opacity: pressed ? 0.6 : 1 })}
    >
      <Moon size={20} color={c.brand} />
    </Pressable>
  );
  return (
    <Screen title={t("tabs.deck")} action={idle} scroll={false}>
      {!ready ? null : pc ? (
        <Empty
          icon={
            <IslandTile>
              <LayoutGrid size={30} color={accents.convert} />
            </IslandTile>
          }
          title={t("deck.emptyTitle")}
          text={t("deck.emptyText")}
        />
      ) : (
        <Empty
          icon={
            <IslandTile>
              <QrCode size={30} color={island.fg} />
            </IslandTile>
          }
          title={t("deck.unpairedTitle")}
          text={t("deck.unpairedText")}
        >
          <Button title={t("deck.pair")} onPress={() => router.push("/pair")} />
        </Empty>
      )}
    </Screen>
  );
}
