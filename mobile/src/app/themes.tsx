/** Settings › Appearance › Theme: the app's and Idle's, with a picture of each. Applied as they are tapped. */
import * as Haptics from "expo-haptics";
import { Check, ImagePlus } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Image, Platform, StyleSheet, View } from "react-native";
import { choosePhoto, MODES, photoUri, setMode, setPlace, useAppearance, type Place } from "@/appearance";
import { Screen } from "@/components/Screen";
import { Preview, Swatch } from "@/components/ThemePreview";
import { ChoiceRow, Row, Section, Segments, SwitchRow } from "@/components/ui";
import { useColors } from "@/theme";
import { alwaysDark, THEME_DEFS, THEME_GROUPS, THEME_IDS, type ThemeId } from "@/themes";

export default function Themes() {
  const { t } = useTranslation();
  const c = useColors();
  const appearance = useAppearance();
  const { mode, app, idle } = appearance;
  const [place, setPlaceShown] = useState<Place>("app");
  const same = place === "idle" && idle === "same";
  const shown = place === "idle" && idle !== "same" ? idle : app;

  const pick = (theme: ThemeId) => {
    Haptics.selectionAsync().catch(() => {});
    setPlace(place, theme);
  };
  const pickPhoto = () => void choosePhoto(place).catch(() => Alert.alert(t("themes.photoFailed")));
  const uri = photoUri(appearance, place);

  return (
    <Screen>
      {/* iOS's navigation bar reaches over the content, as on Settings. */}
      {Platform.OS === "ios" && <View style={s.top} />}
      <View style={s.places}>
        <Segments<Place>
          label={t("appearance.theme")}
          value={place}
          options={[
            { value: "app", label: t("themes.app") },
            { value: "idle", label: t("themes.idle") },
          ]}
          onChange={setPlaceShown}
        />
      </View>
      <Preview place={place} theme={shown} />

      {place === "app" ? (
        <Section footer={alwaysDark(app) ? t("themes.alwaysDark") : undefined}>
          <ChoiceRow
            title={t("themes.mode")}
            value={alwaysDark(app) ? "dark" : mode}
            options={MODES.map((v) => ({ value: v, label: t(`appearance.${v}`) }))}
            onChange={setMode}
            disabled={alwaysDark(app)}
          />
        </Section>
      ) : (
        <Section footer={t("themes.idleHint")}>
          <SwitchRow title={t("themes.same")} value={same} onChange={(on) => setPlace("idle", on ? "same" : app)} />
        </Section>
      )}

      {THEME_GROUPS.map((group) => (
        <Section key={group} title={t(`themes.${group}`)}>
          <View style={s.swatches} accessibilityRole="radiogroup" accessibilityLabel={t(`themes.${group}`)}>
            {THEME_IDS.filter((id) => id !== "photo" && THEME_DEFS[id].group === group).map((id) => (
              <Swatch key={id} theme={id} on={!same && shown === id} onPress={() => pick(id)} />
            ))}
          </View>
        </Section>
      ))}

      <Section title={t("themes.names.photo")} footer={t("themes.photoHint")}>
        <Row
          title={t(uri ? "themes.changePhoto" : "themes.choosePhoto")}
          tone={c.brand}
          onPress={pickPhoto}
          leading={uri ? <Image source={{ uri }} style={s.thumb} resizeMethod="resize" /> : <ImagePlus size={22} color={c.brand} />}
          trailing={uri && !same ? <Check size={20} strokeWidth={2.5} color={c.brand} /> : undefined}
        />
      </Section>
    </Screen>
  );
}

const s = StyleSheet.create({
  top: { height: 70 },
  places: { marginHorizontal: 16, marginTop: 16 },
  swatches: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: 8, paddingVertical: 12, rowGap: 12 },
  thumb: { width: 36, height: 36, borderRadius: 8 },
});
