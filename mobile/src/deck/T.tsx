import { Text, type TextProps } from "react-native";

/** A tile's text: grows with the system's setting, up to what a tile of fixed size holds. */
export const T = (props: TextProps) => <Text maxFontSizeMultiplier={1.2} {...props} />;
