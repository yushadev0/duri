/**
 * A picker wheel, as iOS's timer has: numbers that slide and snap, the one in
 * the middle chosen. Up and down, or sideways for a narrow tile.
 *
 * Its own gesture (PanResponder and Animated, like LevelTile), not a nested
 * ScrollView: the Deck's pages are a scroll view too, and took the swipe. The
 * wheel claims the touch as it starts and keeps the pages still until the
 * finger lifts. A finger that rests without moving opens editing, as
 * anywhere on a tile.
 */
import * as Haptics from "expo-haptics";
import { useContext, useEffect, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, View } from "react-native";
import { tileStyles, useTile } from "@/theme";
import { DeckContext } from "./context";
import { T } from "./T";

/** Still this long: the long press that starts editing. */
const REST_MS = 500;
/** How far a flick carries: its speed (points per ms) times this. */
const CARRY_MS = 180;

interface Props {
  values: readonly number[];
  value: number;
  onChange(value: number): void;
  /** Each number's height, or width when sideways. */
  step: number;
  /** How many show at once: odd, so one is in the middle. */
  shown: number;
  horizontal?: boolean;
  /** "min", read with the number. */
  unit: string;
  fontSize?: number;
}

export function Wheel({ values, value, onChange, step, shown, horizontal, unit, fontSize = 20 }: Props) {
  const s = useS();
  const tile = useTile();
  const { hold, edit } = useContext(DeckContext);
  const at = Math.max(0, values.indexOf(value));
  const [near, setNear] = useState(at);
  const offset = useRef(new Animated.Value(at * step)).current;
  const side = step * shown;
  const pad = step * Math.floor(shown / 2);
  const latest = useRef({ values, onChange, step, at, hold, edit });
  latest.current = { values, onChange, step, at, hold, edit };

  // To the value given, when it changes from outside.
  useEffect(() => {
    offset.setValue(at * step);
    setNear(at);
  }, [at, step, offset]);

  const responder = useMemo(() => {
    let from = 0;
    let now = 0;
    let index = 0;
    let rest: ReturnType<typeof setTimeout> | null = null;
    let moved = false;
    const max = () => (latest.current.values.length - 1) * latest.current.step;
    const clamp = (v: number) => Math.min(max(), Math.max(0, v));
    const tick = (v: number) => {
      const i = Math.round(v / latest.current.step);
      if (i === index) return;
      index = i;
      setNear(i);
      Haptics.selectionAsync().catch(() => {});
    };
    const stopRest = () => {
      if (rest) clearTimeout(rest);
      rest = null;
    };
    const settle = (velocity: number) => {
      stopRest();
      latest.current.hold(false);
      const { step: st, values: vs } = latest.current;
      const i = Math.round(clamp(now - velocity * CARRY_MS) / st);
      index = i;
      setNear(i);
      Animated.spring(offset, { toValue: i * st, useNativeDriver: true, bounciness: 0, speed: 18 }).start();
      if (vs[i] !== vs[latest.current.at]) latest.current.onChange(vs[i]);
    };
    const along = (g: { dx: number; dy: number }) => (horizontal ? g.dx : g.dy);
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => true,
      onMoveShouldSetPanResponderCapture: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        latest.current.hold(true);
        offset.stopAnimation((v) => (from = now = clamp(v)));
        index = Math.round(from / latest.current.step);
        moved = false;
        rest = setTimeout(() => {
          rest = null;
          if (moved) return;
          latest.current.hold(false);
          latest.current.edit();
        }, REST_MS);
      },
      onPanResponderMove: (_, g) => {
        if (Math.abs(g.dx) + Math.abs(g.dy) > 6) {
          moved = true;
          stopRest();
        }
        now = clamp(from - along(g));
        offset.setValue(now);
        tick(now);
      },
      onPanResponderRelease: (_, g) => settle(horizontal ? g.vx : g.vy),
      onPanResponderTerminate: () => settle(0),
    });
  }, [horizontal, offset]);

  const move = Animated.multiply(offset, -1);
  return (
    <View
      {...responder.panHandlers}
      style={[s.box, horizontal ? { width: side, height: step } : { height: side, width: Math.round(step * 1.6) }]}
      accessible
      accessibilityRole="adjustable"
      accessibilityValue={{ text: `${value} ${unit}` }}
      accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => {
        const i = Math.min(values.length - 1, Math.max(0, at + (e.nativeEvent.actionName === "increment" ? 1 : -1)));
        if (i !== at) onChange(values[i]);
      }}
    >
      {/* The band the chosen number sits in. */}
      <View pointerEvents="none" style={[s.band, horizontal ? { left: pad, width: step, top: 0, bottom: 0 } : { top: pad, height: step, left: 0, right: 0 }]} />
      <Animated.View
        pointerEvents="none"
        style={[horizontal ? { flexDirection: "row", paddingLeft: pad } : { paddingTop: pad }, { transform: [horizontal ? { translateX: move } : { translateY: move }] }]}
      >
        {values.map((v, i) => (
          <View key={v} style={[s.cell, horizontal ? { width: step, height: step } : { height: step }]}>
            <T style={[s.number, { fontSize, color: i === near ? tile.fg : tile.fg2 }]} maxFontSizeMultiplier={1}>
              {v}
            </T>
          </View>
        ))}
      </Animated.View>
    </View>
  );
}

const useS = tileStyles((tile) => ({
  box: { overflow: "hidden" },
  band: { position: "absolute", borderRadius: 10, backgroundColor: tile.fill },
  cell: { alignItems: "center", justifyContent: "center" },
  number: { fontWeight: "600", fontVariant: ["tabular-nums"] },
}));
