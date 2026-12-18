/**
 * The short list on the back of a widget.
 *
 * From iOS 26 a scroll view frosts what is near its edges, meant for content
 * passing under a bar; on a card this short that is the whole list. Turning
 * it off takes native code (`UIScrollEdgeEffect.isHidden`), which neither
 * React Native nor the react-native-screens in our builds offers. So on iOS
 * this is a plain view, moved by the finger when the list is longer.
 */
import { ChevronDown } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { tileStyles, useTile } from "@/theme";
import { Animated, Easing, PanResponder, Platform, ScrollView, View } from "react-native";

/** How far a flick carries on, in ms of its speed. */
const GLIDE = 220;

/** Fills its box; with `max`, as tall as what is in it up to that, and it says when there is more below. */
export function CardList({ children, max }: { children: ReactNode; max?: number }) {
  const s = useS();
  const tile = useTile();
  if (Platform.OS === "ios") return <PlainList max={max}>{children}</PlainList>;
  return (
    <ScrollView style={max ? { maxHeight: max, flexGrow: 0 } : s.fill} persistentScrollbar={!!max} nestedScrollEnabled keyboardShouldPersistTaps="handled" indicatorStyle={tile.dark ? "white" : "black"}>
      {children}
    </ScrollView>
  );
}

function PlainList({ children, max }: { children: ReactNode; max?: number }) {
  const s = useS();
  const tile = useTile();
  const [box, setBox] = useState(0);
  const [content, setContent] = useState(0);
  const y = useRef(new Animated.Value(0)).current;
  /** Where it is, or is gliding to. */
  const at = useRef(0);
  /** The furthest up the list goes: 0 when all of it shows. */
  const end = Math.min(0, box - content);
  const limit = useRef(end);
  limit.current = end;
  const [below, setBelow] = useState(true);
  const more = !!max && end < 0 && below;

  // A taller card (the keyboard closed) leaves no gap under the list.
  useEffect(() => {
    if (at.current >= end) return;
    at.current = end;
    y.setValue(end);
  }, [end, y]);

  const pan = useMemo(() => {
    let from = 0;
    const within = (v: number) => Math.min(0, Math.max(limit.current, v));
    const glide = (to: number) => {
      at.current = within(to);
      setBelow(at.current > limit.current + 4);
      Animated.timing(y, { toValue: at.current, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    };
    return PanResponder.create({
      // Taps stay the rows'.
      onMoveShouldSetPanResponderCapture: (_, g) => limit.current < 0 && Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderGrant: () => {
        y.stopAnimation((v) => (from = v));
      },
      onPanResponderMove: (_, g) => {
        // Past an end it follows at a third.
        const to = from + g.dy;
        const inside = within(to);
        at.current = inside;
        setBelow(inside > limit.current + 4);
        y.setValue(inside + (to - inside) / 3);
      },
      onPanResponderRelease: (_, g) => glide(from + g.dy + g.vy * GLIDE),
      onPanResponderTerminate: (_, g) => glide(from + g.dy),
    });
  }, [y]);

  return (
    <View style={[max ? { height: Math.min(content, max) } : s.fill, s.clip]} onLayout={(e) => setBox(e.nativeEvent.layout.height)} {...pan.panHandlers}>
      {/* Out of the flow, so it keeps its own height. */}
      <Animated.View style={[s.content, { transform: [{ translateY: y }] }]} onLayout={(e) => setContent(e.nativeEvent.layout.height)}>
        {children}
      </Animated.View>
      {more && (
        <View style={s.more} pointerEvents="none">
          <ChevronDown size={16} color={tile.solid} strokeWidth={3} />
        </View>
      )}
    </View>
  );
}

const useS = tileStyles((tile) => ({
  fill: { flex: 1 },
  clip: { overflow: "hidden" },
  more: { position: "absolute", bottom: 6, right: 6, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: tile.fg },
  content: { position: "absolute", left: 0, right: 0, top: 0 },
}));
