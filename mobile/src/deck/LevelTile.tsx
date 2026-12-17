/**
 * A 1×1 tile that is its own volume slider, like Control Center's: slide up
 * or down on it, and it fills from the bottom. A tap stays the tile's (it
 * mutes), as does a long press. The level moves from where it was, so
 * touching the tile never makes the sound jump.
 */
import * as Haptics from "expo-haptics";
import { useContext, useMemo, useRef, type ReactNode } from "react";
import { PanResponder, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { DeckContext } from "./context";

/** A move this long up or down, and more so than sideways, is a slide. */
const SLIDE = 5;
/** A finger that rested this long is on its way to the long press that starts editing. */
const REST_MS = 400;

interface Props {
  /** 0–1 */
  level: number;
  muted: boolean;
  live: boolean;
  onChange(level: number): void;
  onCommit(level: number): void;
  children: ReactNode;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function LevelTile({ children, ...props }: Props) {
  const { hold } = useContext(DeckContext);
  // Handlers read the latest props through a ref: the responder is made once.
  const latest = useRef({ ...props, hold });
  latest.current = { ...props, hold };
  const height = useRef(1);

  const responder = useMemo(() => {
    let began = 0;
    let from = 0;
    let at = 0;
    const end = () => {
      latest.current.hold(false);
      latest.current.onCommit(at);
    };
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: () => {
        began = Date.now();
        return false;
      },
      // Taken from the button inside, which then doesn't count as tapped.
      onMoveShouldSetPanResponderCapture: (_, g) =>
        latest.current.live && g.numberActiveTouches === 1 && Math.abs(g.dy) > SLIDE && Math.abs(g.dy) > Math.abs(g.dx) && Date.now() - began < REST_MS,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        latest.current.hold(true);
        from = at = clamp(latest.current.level);
      },
      onPanResponderMove: (_, g) => {
        const to = clamp(from - g.dy / height.current);
        if (to === at) return;
        at = to;
        if (at === 0 || at === 1) Haptics.selectionAsync().catch(() => {});
        latest.current.onChange(at);
      },
      onPanResponderRelease: end,
      onPanResponderTerminate: end,
    });
  }, []);

  return (
    <View {...responder.panHandlers} style={s.tile} onLayout={(e: LayoutChangeEvent) => (height.current = Math.max(1, e.nativeEvent.layout.height))}>
      <View pointerEvents="none" style={[s.level, props.muted && s.muted, !props.live && s.off, { height: `${clamp(props.level) * 100}%` }]} />
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  tile: { flex: 1, alignSelf: "stretch" },
  // Light enough to see, dark enough for the small grey text on it (5.1:1).
  level: { position: "absolute", left: 0, right: 0, bottom: 0, backgroundColor: "rgba(255,255,255,0.16)" },
  muted: { backgroundColor: "rgba(255,255,255,0.07)" },
  off: { opacity: 0.5 },
});
