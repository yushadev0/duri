/** The Deck's +: every widget, added to the page that was on screen. */
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Plus } from "lucide-react-native";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import { Screen } from "@/components/Screen";
import { Button, Row, Section, Separator } from "@/components/ui";
import { WIDGETS, type WidgetKind } from "@/deck/grid";
import { addWidget } from "@/deck/store";
import { WIDGET_ICONS } from "@/deck/widgets";
import { useColors } from "@/theme";

export default function AddWidget() {
  const { t } = useTranslation();
  const c = useColors();
  const pick = (kind: WidgetKind) => {
    Haptics.selectionAsync().catch(() => {});
    addWidget(kind);
    router.back();
  };
  return (
    <Screen>
      <Section footer={t("deck.addHint")}>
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
  close: { margin: 16 },
});
