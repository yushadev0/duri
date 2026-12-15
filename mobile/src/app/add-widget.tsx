/** The Deck's +: the PC's buttons and every widget, added to the page that was on screen. */
import { deckColor, deckIcon } from "@duri/protocol";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Plus } from "lucide-react-native";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Image, StyleSheet, View } from "react-native";
import { Screen } from "@/components/Screen";
import { Button, Row, Section, Separator } from "@/components/ui";
import { WIDGETS, type TileKind } from "@/deck/grid";
import { DECK_ICON_VIEWS } from "@/deck/icons";
import { addTile } from "@/deck/store";
import { WIDGET_ICONS } from "@/deck/widgets";
import { useTopic } from "@/link/topics";
import { useColors } from "@/theme";

export default function AddWidget() {
  const { t } = useTranslation();
  const c = useColors();
  const buttons = useTopic("deck.buttons");
  const pick = (kind: TileKind, button?: string) => {
    Haptics.selectionAsync().catch(() => {});
    addTile(kind, button);
    router.back();
  };
  return (
    <Screen>
      {/* The sheet's title bar reaches a little over the content. */}
      <View style={s.top} />
      <Section title={t("deck.buttons")} footer={t("deck.buttonsHint")}>
        {buttons?.length ? (
          buttons.map((b, i) => {
            const Icon = DECK_ICON_VIEWS[deckIcon(b.icon)];
            return (
              <Fragment key={b.id}>
                {i > 0 && <Separator />}
                <Row
                  title={b.name}
                  leading={<View style={s.icon}>{b.icon === "app" && b.image ? <Image source={{ uri: b.image }} style={s.image} /> : <Icon size={20} color={deckColor(b.color)} />}</View>}
                  trailing={<Plus size={20} color={c.brand} />}
                  onPress={() => pick("button", b.id)}
                />
              </Fragment>
            );
          })
        ) : (
          <Row title={t("deck.noButtons")} />
        )}
      </Section>
      <Section title={t("deck.widgetsTitle")} footer={t("deck.addHint")}>
        {WIDGETS.map((kind, i) => {
          const { Icon, color } = WIDGET_ICONS[kind];
          return (
            <Fragment key={kind}>
              {i > 0 && <Separator />}
              <Row
                title={t(`deck.widgets.${kind}`)}
                detail={t(`deck.about.${kind}`)}
                leading={
                  <View style={s.icon}>
                    <Icon size={20} color={color} />
                  </View>
                }
                trailing={<Plus size={20} color={c.brand} />}
                onPress={() => pick(kind)}
              />
            </Fragment>
          );
        })}
      </Section>
      <View style={s.close}>
        <Button title={t("pc.cancel")} variant="plain" onPress={() => router.back()} />
      </View>
    </Screen>
  );
}

const s = StyleSheet.create({
  icon: { width: 36, height: 36, borderRadius: 10, backgroundColor: "#000", alignItems: "center", justifyContent: "center" },
  image: { width: 26, height: 26 },
  top: { height: 50 },
  close: { margin: 16 },
});
