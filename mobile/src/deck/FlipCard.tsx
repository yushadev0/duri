/**
 * A widget turning over to show its settings: tapped while editing, the tile
 * leaves its place, turns and grows into a card in the middle of the screen,
 * and goes back when done. Each half of the turn is its own view, never past
 * 90°, so nothing depends on how a platform draws the back of a view.
 *
 * Scaled text is a stretched picture of itself, so what is on a side fades
 * while the side is far from its own size, and at rest the card has no
 * transform at all.
 */
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState, type ComponentRef } from "react";
import { useTranslation } from "react-i18next";
import { Animated, BackHandler, Easing, Keyboard, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReduceMotion } from "@/idle/MusicPage";
import { tileStyles, type, useTile } from "@/theme";
import { hasSettings, type SettingsKind } from "./options";
import { closeSettings, itemOf, useDeck, type Flip } from "./store";
import { Tile, WIDGET_ICONS } from "./widgets";
import { WidgetSettings } from "./WidgetSettings";

const TURN_MS = 460;
const FADE_MS = 180;
/** The card at most; less on a small screen or over the keyboard. */
const WIDTH = 380;
const HEIGHTS: Record<SettingsKind, number> = { clock: 490, weather: 430, music: 360, lyrics: 330, disk: 340, volume: 340, mixer: 380, files: 420, agents: 240, system: 220, temp: 220, fps: 380 };
const MARGIN = 16;

interface Area {
  w: number;
  h: number;
  /** The overlay's corner in the window, where tiles are measured. */
  x: number;
  y: number;
}

/** Always there, so its size is known when a tile is tapped. */
export function FlipLayer() {
  const { flip } = useDeck();
  const host = useRef<ComponentRef<typeof View>>(null);
  const [area, setArea] = useState<Area | null>(null);
  return (
    <View
      ref={host}
      style={StyleSheet.absoluteFill}
      pointerEvents={flip ? "auto" : "none"}
      collapsable={false}
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        host.current?.measureInWindow((x, y) => setArea({ w, h, x, y }));
      }}
    >
      {flip && area && <Card key={flip.id} flip={flip} area={area} />}
    </View>
  );
}

function Card({ flip, area }: { flip: Flip; area: Area }) {
  const { t } = useTranslation();
  const tile = useTile();
  const s = useS();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReduceMotion();
  /** 0 in its place on the Deck, 1 turned over. */
  const turn = useRef(new Animated.Value(0)).current;
  /** Turned over and at rest; `closing` turns it back. */
  const [settled, setSettled] = useState(false);
  const [closing, setClosing] = useState(false);
  const [keyboardTop, setKeyboardTop] = useState<number | null>(null);
  // A turned device moved the tiles: then the card only fades.
  const opened = useRef(area).current;
  const moved = opened.w !== area.w || opened.h > area.h + 100;
  const fades = reduceMotion || moved;

  // As large as it is on screen: the other orientation may have it in another size, and what is on by itself depends on it.
  const found = itemOf(flip.id);
  const item = found && { ...found, size: flip.size };

  useEffect(() => {
    Animated.timing(turn, { toValue: 1, duration: reduceMotion ? FADE_MS : TURN_MS, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start(({ finished }) => finished && setSettled(true));
    // Only as it opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = useCallback(() => {
    Keyboard.dismiss();
    setSettled(false);
    setClosing(true);
  }, []);
  // After the card has its transforms again.
  useEffect(() => {
    if (!closing) return;
    Haptics.selectionAsync().catch(() => {});
    Animated.timing(turn, { toValue: 0, duration: fades ? FADE_MS : TURN_MS, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }).start(closeSettings);
    // Once, however it looked when it began.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closing]);

  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    const ios = Platform.OS === "ios";
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (e) => {
      if (ios) Keyboard.scheduleLayoutAnimation(e);
      setKeyboardTop(e.endCoordinates.screenY);
    });
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", (e) => {
      if (ios) Keyboard.scheduleLayoutAnimation(e);
      setKeyboardTop(null);
    });
    return () => {
      back.remove();
      show.remove();
      hide.remove();
    };
  }, [close]);

  // Its tile is gone (the layout changed under it).
  const gone = !item || !hasSettings(item.kind);
  useEffect(() => {
    if (gone) closeSettings();
  }, [gone]);
  if (!item || !hasSettings(item.kind)) return null;

  const top = insets.top + 8;
  const bottom = keyboardTop === null ? area.h - insets.bottom - 8 : Math.min(area.h, keyboardTop - area.y) - 8;
  const width = Math.min(WIDTH, area.w - insets.left - insets.right - 2 * MARGIN);
  const height = Math.max(150, Math.min(HEIGHTS[item.kind], bottom - top));
  const left = (area.w - width) / 2;
  const at = top + Math.max(0, (bottom - top - height) / 2);
  // From the tile's centre to the card's.
  const dx = left + width / 2 - (flip.x - area.x + flip.width / 2);
  const dy = at + height / 2 - (flip.y - area.y + flip.height / 2);

  const ends = (from: number, to: number) => turn.interpolate({ inputRange: [0, 1], outputRange: [from, to] });
  const half = (from: string, to: string, first: boolean) =>
    turn.interpolate({ inputRange: first ? [0, 0.5] : [0.5, 1], outputRange: [from, to], extrapolate: "clamp" });
  const frontTurn = { transform: [{ perspective: 1200 }, { rotateY: half("0deg", "90deg", true) }, { scaleX: ends(1, width / flip.width) }, { scaleY: ends(1, height / flip.height) }] };
  const backTurn = { transform: [{ perspective: 1200 }, { rotateY: half("-90deg", "0deg", false) }, { scaleX: ends(flip.width / width, 1) }, { scaleY: ends(flip.height / height, 1) }] };
  const backShown = fades ? turn : turn.interpolate({ inputRange: [0, 0.499, 0.5, 1], outputRange: [0, 0, 1, 1] });
  const still = fades || settled;
  const frontText = turn.interpolate({ inputRange: [0, 0.3], outputRange: [1, 0], extrapolate: "clamp" });
  const backText = still ? 1 : turn.interpolate({ inputRange: [0.6, 1], outputRange: [0, 1], extrapolate: "clamp" });
  const color = tile.solid;
  const { Icon, color: tint } = WIDGET_ICONS[item.kind];
  const name = t(`deck.widgets.${item.kind}`);

  return (
    <View style={s.fill} accessibilityViewIsModal onAccessibilityEscape={close}>
      <Animated.View style={[StyleSheet.absoluteFill, s.dim, { opacity: turn }]}>
        <Pressable style={s.fill} onPress={close} accessible={false} />
      </Animated.View>

      {!fades && (
        <Animated.View
          pointerEvents="none"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={{
            position: "absolute",
            left: flip.x - area.x,
            top: flip.y - area.y,
            width: flip.width,
            height: flip.height,
            opacity: turn.interpolate({ inputRange: [0, 0.499, 0.5, 1], outputRange: [1, 1, 0, 0] }),
            transform: [{ translateX: ends(0, dx) }, { translateY: ends(0, dy) }],
          }}
        >
          <Animated.View style={[s.card, { backgroundColor: color }, frontTurn]}>
            <Animated.View style={[s.fill, { opacity: frontText }]}>
              <Tile item={item} width={flip.width} height={flip.height} />
            </Animated.View>
          </Animated.View>
        </Animated.View>
      )}

      <Animated.View
        style={{
          position: "absolute",
          left,
          top: at,
          width,
          height,
          opacity: backShown,
          transform: still ? [] : [{ translateX: ends(-dx, 0) }, { translateY: ends(-dy, 0) }],
        }}
      >
        <Animated.View style={[s.card, { backgroundColor: color }, still ? s.flat : backTurn]}>
          <Animated.View style={[s.fill, { opacity: backText }]}>
            <View style={s.head}>
              <Icon size={20} color={tile.paint(tint)} />
              <Text style={s.name} numberOfLines={1} maxFontSizeMultiplier={1.3} accessibilityRole="header">
                {name}
              </Text>
              <Pressable onPress={close} accessibilityRole="button" hitSlop={6} style={({ pressed }) => [s.done, pressed && s.pressed]}>
                <Text style={s.doneText} maxFontSizeMultiplier={1.3}>
                  {t("deck.done")}
                </Text>
              </Pressable>
            </View>
            <WidgetSettings item={item} />
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const useS = tileStyles((tile) => ({
  fill: { flex: 1 },
  dim: { backgroundColor: "rgba(0,0,0,0.5)" },
  card: { flex: 1, borderRadius: 22, overflow: "hidden" },
  flat: { transform: [] },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 18, paddingRight: 12, paddingVertical: 10 },
  name: { ...type.headline, flex: 1, color: tile.fg },
  done: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, backgroundColor: tile.fill, alignItems: "center", justifyContent: "center" },
  doneText: { ...type.subhead, fontWeight: "600", color: tile.fg },
  pressed: { opacity: 0.6 },
}));
