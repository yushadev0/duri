/**
 * The short list on the back of a widget.
 *
 * From iOS 26 a scroll view frosts what is near its edges, meant for content
 * passing under a bar; on a card this short that is the whole list. Turning
 * it off takes native code (`UIScrollEdgeEffect.isHidden`), which neither
 * React Native nor the react-native-screens in our builds offers. So on iOS
 * this is a plain view, moved by the finger when the list is longer.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, PanResponder, Platform, ScrollView, StyleSheet, View } from "react-native";

/** How far a flick carries on, in ms of its speed. */
const GLIDE = 220;

export function CardList({ children }: { children: ReactNode }) {
  if (Platform.OS === "ios") return <PlainList>{children}</PlainList>;
  return (
    <ScrollView style={s.fill} keyboardShouldPersistTaps="handled" indicatorStyle="white">
      {children}
    </ScrollView>
  );
}

function PlainList({ children }: { children: ReactNode }) {
  const [box, setBox] = useState(0);
  const [content, setContent] = useState(0);
  const y = useRef(new Animated.Value(0)).current;
  /** Where it is, or is gliding to. */
  const at = useRef(0);
  /** The furthest up the list goes: 0 when all of it shows. */
  const end = Math.min(0, box - content);
  const limit = useRef(end);
  limit.current = end;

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
        y.setValue(inside + (to - inside) / 3);
      },
      onPanResponderRelease: (_, g) => glide(from + g.dy + g.vy * GLIDE),
      onPanResponderTerminate: (_, g) => glide(from + g.dy),
    });
  }, [y]);

  return (
    <View style={[s.fill, s.clip]} onLayout={(e) => setBox(e.nativeEvent.layout.height)} {...pan.panHandlers}>
      {/* Out of the flow, so it keeps its own height. */}
      <Animated.View style={[s.content, { transform: [{ translateY: y }] }]} onLayout={(e) => setContent(e.nativeEvent.layout.height)}>
        {children}
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  clip: { overflow: "hidden" },
  content: { position: "absolute", left: 0, right: 0, top: 0 },
});
