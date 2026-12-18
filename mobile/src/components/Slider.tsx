/**
 * A thick track you can tap or drag, like Control Center's: for volume and
 * for seeking. Plain React Native (no native module). VoiceOver and TalkBack
 * see an adjustable control and step it with swipes.
 */
import { useRef, useState } from "react";
import { PanResponder, StyleSheet, View, type ColorValue, type LayoutChangeEvent } from "react-native";

interface Props {
  /** 0–1 */
  value: number;
  /** While dragging. */
  onChange?(value: number): void;
  /** On release, and on each accessibility step. */
  onCommit(value: number): void;
  height?: number;
  fill: ColorValue;
  track: ColorValue;
  disabled?: boolean;
  /** Only shows: touches pass it by, and it doesn't look switched off. */
  readOnly?: boolean;
  accessibilityLabel: string;
  /** What a screen reader says for the value ("40 percent", "1:23 of 3:45"). */
  accessibilityValue: string;
  /** The finger went down (true) or up: a scroll view around it can hold still. */
  onActive?(on: boolean): void;
  /** Step for accessibility swipes, 0–1. */
  step?: number;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function Slider({ value, onChange, onCommit, onActive, height = 8, fill, track, disabled, readOnly, accessibilityLabel, accessibilityValue, step = 0.05 }: Props) {
  const width = useRef(1);
  const start = useRef(0);
  const [drag, setDrag] = useState<number | null>(null);
  // Handlers read the latest props through a ref: the responder is made once.
  const props = useRef({ onChange, onCommit, onActive, disabled: disabled || readOnly });
  props.current = { onChange, onCommit, onActive, disabled: disabled || readOnly };

  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !props.current.disabled,
      onMoveShouldSetPanResponder: () => !props.current.disabled,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        props.current.onActive?.(true);
        start.current = e.nativeEvent.locationX;
        const v = clamp(start.current / width.current);
        setDrag(v);
        props.current.onChange?.(v);
      },
      onPanResponderMove: (_, g) => {
        const v = clamp((start.current + g.dx) / width.current);
        setDrag(v);
        props.current.onChange?.(v);
      },
      onPanResponderRelease: (_, g) => {
        const v = clamp((start.current + g.dx) / width.current);
        setDrag(null);
        props.current.onActive?.(false);
        props.current.onCommit(v);
      },
      onPanResponderTerminate: () => {
        setDrag(null);
        props.current.onActive?.(false);
      },
    }),
  ).current;

  const shown = drag ?? clamp(value);
  return (
    <View
      {...responder.panHandlers}
      onLayout={(e: LayoutChangeEvent) => (width.current = Math.max(1, e.nativeEvent.layout.width))}
      // The touch area is at least 44 pt tall whatever the track's height.
      style={[s.hit, { minHeight: Math.max(44, height), opacity: disabled ? 0.4 : 1 }]}
      accessible
      accessibilityRole={readOnly ? "progressbar" : "adjustable"}
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: accessibilityValue }}
      accessibilityState={{ disabled: !!disabled }}
      accessibilityActions={readOnly ? undefined : [{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={(e) => {
        if (disabled || readOnly) return;
        onCommit(clamp(value + (e.nativeEvent.actionName === "increment" ? step : -step)));
      }}
    >
      <View pointerEvents="none" style={[s.track, { height, borderRadius: height / 2, backgroundColor: track }]}>
        <View style={{ width: `${shown * 100}%`, height: "100%", backgroundColor: fill }} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  hit: { justifyContent: "center", alignSelf: "stretch" },
  track: { overflow: "hidden", width: "100%" },
});
