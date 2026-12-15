import { useContext, type ReactNode } from "react";
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import { DeckContext } from "./context";

/** A button that also starts editing on a long press, as the tile around it does. */
export function Tap({
  label,
  hint,
  disabled,
  hidden,
  onPress,
  style,
  children,
}: {
  label?: string;
  hint?: string;
  disabled?: boolean;
  /** Another button already says the same to a screen reader. */
  hidden?: boolean;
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
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!disabled }}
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
