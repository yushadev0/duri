/** The first launch's tour: the Deck, Idle, a theme to pick, and what pairing needs. Also from Settings › About. */
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { Monitor, QrCode, Wifi } from "lucide-react-native";
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { setPlace, useAppearance } from "@/appearance";
import { Scenery } from "@/components/Scenery";
import { Preview, Swatch } from "@/components/ThemePreview";
import { Button, RowIcon } from "@/components/ui";
import { updateDeckSettings } from "@/deck/settings";
import { useReduceMotion } from "@/idle/MusicPage";
import { useLink } from "@/link/LinkProvider";
import { type, useColors } from "@/theme";
import type { ThemeId } from "@/themes";

const PAGES = ["deck", "idle", "theme", "pair"] as const;
/** One or two of each kind; the rest are in Settings. */
const SOME: ThemeId[] = ["duri", "lavender", "peach", "nebula", "durian"];
const STEPS = [
  { key: "install", Icon: Monitor },
  { key: "network", Icon: Wifi },
  { key: "scan", Icon: QrCode },
] as const;

export default function Welcome() {
  const { t } = useTranslation();
  const c = useColors();
  const { app, idle } = useAppearance();
  const { pc } = useLink();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const [page, setPage] = useState(0);
  const beside = width > height;
  const last = page === PAGES.length - 1;

  useEffect(() => updateDeckSettings({ welcomed: true }), []);
  // The device was turned: stay on the page.
  const shown = useRef(page);
  useEffect(() => {
    shown.current = page;
  }, [page]);
  useEffect(() => pager.current?.scrollTo({ x: shown.current * width, animated: false }), [width]);

  const close = () => {
    // The tip is for a Deck that is new to them.
    if (!pc) updateDeckSettings({ tip: true });
    router.back();
  };
  const next = () => {
    if (!last) return pager.current?.scrollTo({ x: (page + 1) * width, animated: !reduceMotion });
    close();
    if (!pc) router.push("/pair");
  };

  const pictures: Record<(typeof PAGES)[number], ReactNode> = {
    deck: <Preview place="app" theme={app} />,
    idle: <Preview place="idle" theme={idle === "same" ? app : idle} />,
    theme: (
      <View style={s.theme}>
        <Preview place="app" theme={app} />
        <View style={s.swatches} accessibilityRole="radiogroup" accessibilityLabel={t("appearance.theme")}>
          {SOME.map((id) => (
            <Swatch
              key={id}
              theme={id}
              on={app === id}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setPlace("app", id);
              }}
            />
          ))}
        </View>
      </View>
    ),
    pair: (
      <View style={[s.steps, { backgroundColor: c.surface }]}>
        {STEPS.map(({ key, Icon }) => (
          <View key={key} style={s.step}>
            <RowIcon>
              <Icon size={20} color={c.brand} />
            </RowIcon>
            <Text style={[type.body, s.stepText, { color: c.label }]}>{t(`welcome.steps.${key}`)}</Text>
          </View>
        ))}
      </View>
    ),
  };

  return (
    <View style={[s.fill, { backgroundColor: c.background, paddingTop: insets.top, paddingBottom: insets.bottom + 16 }]}>
      <Scenery place="app" still dim />
      <View style={s.top}>
        {!last && (
          <Pressable onPress={close} accessibilityRole="button" hitSlop={8} style={({ pressed }) => [s.skip, pressed && s.pressed]}>
            <Text style={[type.body, { color: c.brand }]}>{t("welcome.skip")}</Text>
          </Pressable>
        )}
      </View>
      <ScrollView
        ref={pager}
        style={s.fill}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => setPage(Math.min(PAGES.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width))))}
      >
        {PAGES.map((key, i) => (
          <ScrollView
            key={key}
            style={{ width }}
            contentContainerStyle={[s.page, beside && s.beside]}
            // Only the page on screen, for a screen reader.
            accessibilityElementsHidden={i !== page}
            importantForAccessibility={i === page ? "auto" : "no-hide-descendants"}
          >
            <View style={beside ? s.half : s.picture}>{pictures[key]}</View>
            <View style={[s.texts, beside && s.half]}>
              <Text style={[type.title, s.text, { color: c.label }]} accessibilityRole="header">
                {t(`welcome.${key}Title`)}
              </Text>
              <Text style={[type.body, s.text, { color: c.secondaryLabel }]}>{t(`welcome.${key}Text`)}</Text>
            </View>
          </ScrollView>
        ))}
      </ScrollView>
      <View style={s.dots} accessible accessibilityLabel={t("welcome.page", { page: page + 1, count: PAGES.length })}>
        {PAGES.map((key, i) => (
          <View key={key} style={[s.dot, { backgroundColor: c.label, opacity: i === page ? 1 : 0.3 }]} />
        ))}
      </View>
      <View style={s.actions}>
        <Button title={t(!last ? "welcome.next" : pc ? "deck.done" : "deck.pair")} onPress={next} />
        {last && !pc && <Button title={t("welcome.later")} variant="plain" onPress={close} />}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  top: { minHeight: 44, flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: 20 },
  skip: { minHeight: 44, justifyContent: "center" },
  pressed: { opacity: 0.5 },
  page: { flexGrow: 1, justifyContent: "center", alignItems: "center", gap: 28, padding: 24 },
  beside: { flexDirection: "row" },
  half: { flex: 1 },
  picture: { alignSelf: "stretch" },
  texts: { gap: 10, maxWidth: 440 },
  text: { textAlign: "center" },
  theme: { gap: 16, alignSelf: "center", width: "100%", maxWidth: 400 },
  swatches: { flexDirection: "row" },
  steps: { borderRadius: 20, borderCurve: "continuous", padding: 20, gap: 18, alignSelf: "center", width: "100%", maxWidth: 400 },
  step: { flexDirection: "row", alignItems: "center", gap: 14 },
  stepText: { flex: 1 },
  dots: { flexDirection: "row", justifyContent: "center", gap: 8, paddingVertical: 16 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  actions: { paddingHorizontal: 24, gap: 4, width: "100%", maxWidth: 448, alignSelf: "center" },
});
