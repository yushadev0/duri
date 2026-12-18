/** Pictures of a theme: a small Deck or Idle, and the round swatch to pick it with. */
import { Check } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { photoUri, useAppearance, type Place } from "@/appearance";
import { ScenePicture } from "@/components/Scenery";
import { useReduceMotion } from "@/idle/MusicPage";
import { DigitalClock, useNow } from "@/idle/widgets";
import { accents, TileColors, type, useColors } from "@/theme";
import { idleLook, lookOf, PHOTO_DIM, THEME_DEFS, type ThemeId } from "@/themes";

const PREVIEW = { w: 280, h: 168 };

/** A small Deck, or Idle's clock, in the theme. */
export function Preview({ place, theme }: { place: Place; theme: ThemeId }) {
  const c = useColors();
  const appearance = useAppearance();
  const now = useNow(60_000);
  const reduceMotion = useReduceMotion();
  const idle = place === "idle";
  const look = lookOf(theme, c.dark);
  const tile = idle ? idleLook(theme) : look.tile;
  const { scene } = THEME_DEFS[theme];
  const uri = photoUri(appearance, place);
  const chip = (flex: number, children?: React.ReactNode) => <View style={[s.chip, { flex, backgroundColor: tile.bg }]}>{children}</View>;
  const line = (width: number, color: string) => <View style={{ width, height: 6, borderRadius: 3, backgroundColor: color }} />;
  return (
    <View
      style={[s.preview, { backgroundColor: idle ? tile.solid : look.seed.page, borderColor: c.separator }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {scene && <ScenePicture key={theme} scene={scene} {...PREVIEW} still={idle || reduceMotion} />}
      {uri && <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" resizeMethod="resize" />}
      {(uri || (idle && scene)) && <View style={[StyleSheet.absoluteFill, { backgroundColor: "#000000", opacity: uri ? PHOTO_DIM : 0.55 }]} />}
      <TileColors value={tile}>
        {idle ? (
          <View style={s.center}>
            <DigitalClock now={now} seconds={false} size={58} />
            {line(84, tile.fg2)}
          </View>
        ) : (
          <View style={s.chips}>
            <View style={s.chipRow}>
              {chip(2, <DigitalClock now={now} seconds={false} size={34} />)}
              {chip(1, <View style={[s.ring, { borderColor: tile.paint(accents.clipboard) }]} />)}
            </View>
            <View style={s.chipRow}>
              {chip(1, <View style={[s.dot, { backgroundColor: tile.paint(accents.timer) }]} />)}
              {chip(
                2,
                <View style={s.song}>
                  <View style={[s.cover, { backgroundColor: look.seed.brand }]} />
                  <View style={s.lines}>
                    {line(62, tile.fg)}
                    {line(42, tile.paint(accents.music))}
                  </View>
                </View>,
              )}
            </View>
          </View>
        )}
      </TileColors>
    </View>
  );
}

const SWATCH = 50;

export function Swatch({ theme, on, onPress }: { theme: ThemeId; on: boolean; onPress(): void }) {
  const { t } = useTranslation();
  const c = useColors();
  const { seed } = lookOf(theme, c.dark);
  const { scene } = THEME_DEFS[theme];
  const name = t(`themes.names.${theme}`);
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityLabel={name} accessibilityState={{ checked: on }} style={({ pressed }) => [s.swatch, { opacity: pressed ? 0.6 : 1 }]}>
      <View style={[s.outline, { borderColor: on ? c.brand : "transparent" }]}>
        <View style={[s.circle, { backgroundColor: seed.page, borderColor: c.separator }]}>
          {scene ? <ScenePicture scene={scene} w={SWATCH} h={SWATCH} plain /> : <View style={[s.half, { backgroundColor: seed.brand }]} />}
        </View>
        {on && (
          <View style={[s.check, { backgroundColor: c.brand, borderColor: c.surface }]}>
            <Check size={13} strokeWidth={3.5} color={c.onBrand} />
          </View>
        )}
      </View>
      <Text style={[type.footnote, s.name, { color: c.label, fontWeight: on ? "600" : "400" }]} numberOfLines={2} maxFontSizeMultiplier={1.4}>
        {name}
      </Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  preview: { width: PREVIEW.w, height: PREVIEW.h, alignSelf: "center", marginTop: 20, borderRadius: 26, borderCurve: "continuous", borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8 },
  chips: { flex: 1, padding: 12, gap: 8 },
  chipRow: { flex: 1, flexDirection: "row", gap: 8 },
  chip: { borderRadius: 14, borderCurve: "continuous", alignItems: "center", justifyContent: "center", paddingHorizontal: 10 },
  ring: { width: 34, height: 34, borderRadius: 17, borderWidth: 5 },
  dot: { width: 26, height: 26, borderRadius: 13 },
  song: { flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "stretch" },
  cover: { width: 40, height: 40, borderRadius: 9 },
  lines: { gap: 8 },
  // Five in a row on a phone, more where there is room.
  swatch: { width: "19.9%", maxWidth: 88, alignItems: "center", gap: 4 },
  outline: { padding: 3, borderWidth: 2.5, borderRadius: 40 },
  circle: { width: SWATCH, height: SWATCH, borderRadius: SWATCH / 2, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  half: { position: "absolute", width: SWATCH * 1.5, height: SWATCH, left: -SWATCH * 0.1, top: SWATCH * 0.62, transform: [{ rotate: "-24deg" }] },
  check: { position: "absolute", right: -1, bottom: -1, width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  name: { textAlign: "center" },
});
