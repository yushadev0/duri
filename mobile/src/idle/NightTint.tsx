/**
 * Night Mode: everything under it turns monochrome red, as StandBy does in
 * the dark. It is laid over the whole of Idle with blend modes, so covers and
 * the Skia looks turn red too, and black stays black.
 */
import { Platform, StyleSheet, View } from "react-native";
import { isNight } from "./night";
import { useIdleSettings } from "./settings";
import { useNow } from "./widgets";

/** Android blends views from version 10 (API 29); before that the layers would just cover the screen. */
export const nightSupported = Platform.OS !== "android" || Number(Platform.Version) >= 29;

/** Whether Idle is red now; with Auto it changes by itself, on the minute. */
export function useNight() {
  const settings = useIdleSettings();
  return isNight(settings, useNow(60_000)) && nightSupported;
}

export function NightTint() {
  return (
    <>
      {/* To grey, so a blue or green accent doesn't vanish in the red. */}
      <View style={[s.layer, { backgroundColor: "#808080", mixBlendMode: "saturation" }]} pointerEvents="none" />
      {/* Greys a little brighter: secondary text is then 4.9:1 in red (2.8:1 without). */}
      <View style={[s.layer, { backgroundColor: "#4d4d4d", mixBlendMode: "color-dodge" }]} pointerEvents="none" />
      {/* White becomes this red, 6.2:1 on black. */}
      <View style={[s.layer, { backgroundColor: "#ff453a", mixBlendMode: "multiply" }]} pointerEvents="none" />
    </>
  );
}

const s = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill },
});
