import { useContext, type ReactNode } from "react";
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { DeckContext } from "./context";

/** A button that also starts editing on a long press, as the tile around it does. */
export function Tap({
  label,
  hint,
  disabled,
  hidden,
  adjust,
  onPress,
  style,
  children,
}: {
  label?: string;
  hint?: string;
  disabled?: boolean;
  /** Another button already says the same to a screen reader. */
  hidden?: boolean;
  /** The tile is also a slider: what a screen reader says for its level, and its swipes up and down. */
  adjust?: { value: string; by(step: number): void };
  onPress?(): void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const { edit } = useContext(DeckContext);
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      onLongPress={edit}
      accessible={!hidden}
      accessibilityRole={adjust ? "adjustable" : onPress ? "button" : undefined}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!disabled }}
      accessibilityValue={adjust && { text: adjust.value }}
      accessibilityActions={adjust && [{ name: "increment" }, { name: "decrement" }]}
      onAccessibilityAction={adjust && ((e) => adjust.by(e.nativeEvent.actionName === "increment" ? 0.05 : -0.05))}
      style={({ pressed }) => [style, disabled ? s.disabled : pressed && onPress ? s.pressed : null]}
    >
      {children}
    </Pressable>
  );
}

const s = StyleSheet.create({
  disabled: { opacity: 0.35 },
  pressed: { opacity: 0.6 },
});
