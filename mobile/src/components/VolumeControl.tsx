/**
 * The PC's master volume: `useVolume`, also behind the Deck's Volume
 * widget, and `VolumeInline`, a thin bar under Music's transport.
 */
import * as Haptics from "expo-haptics";
import { Volume, Volume1, Volume2, VolumeX } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View, type ColorValue } from "react-native";
import { Slider } from "@/components/Slider";
import { useLevel } from "@/components/useLevel";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { useColors } from "@/theme";

export function useVolume() {
  const volume = useTopic("volume");
  const { call, status } = useLink();
  const live = status.state === "connected" && !!volume?.available;
  const level = useLevel(volume?.level ?? 0, (v) => {
    call("volume.set", { level: v }).catch(() => {});
  });
  return {
    ...level,
    volume,
    live,
    muted: !!volume?.muted,
    toggleMute: () => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      call("volume.toggleMute").catch(() => {});
    },
  };
}

export function volumeIcon(percent: number, muted: boolean) {
  return muted || percent === 0 ? VolumeX : percent < 34 ? Volume : percent < 67 ? Volume1 : Volume2;
}

/** For Music: mute button, bar, loud icon. `fill` follows the cover's tint. */
export function VolumeInline({ fill }: { fill: ColorValue }) {
  const { t } = useTranslation();
  const c = useColors();
  const v = useVolume();
  if (!v.volume?.available) return null;
  const Icon = volumeIcon(v.percent, v.muted);
  return (
    <View style={[s.inline, !v.live && s.dim]}>
      <Pressable
        onPress={v.toggleMute}
        disabled={!v.live}
        hitSlop={6}
        accessibilityRole="switch"
        accessibilityLabel={t("sound.mute")}
        accessibilityState={{ checked: v.muted, disabled: !v.live }}
        style={({ pressed }) => [s.inlineIcon, { opacity: pressed ? 0.5 : 1 }]}
      >
        <Icon size={20} color={c.secondaryLabel as string} />
      </Pressable>
      <View style={s.inlineBar}>
        <Slider
          value={v.level}
          onChange={v.onChange}
          onCommit={v.onCommit}
          height={6}
          fill={v.muted ? c.secondaryLabel : fill}
          track={c.fill}
          disabled={!v.live}
          accessibilityLabel={t("sound.volume")}
          accessibilityValue={v.muted ? t("sound.muted") : t("sound.percent", { value: v.percent })}
        />
      </View>
      <View style={s.inlineIcon} accessibilityElementsHidden importantForAccessibility="no">
        <Volume2 size={20} color={c.secondaryLabel as string} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  dim: { opacity: 0.5 },
  inline: { flexDirection: "row", alignItems: "center", gap: 4 },
  inlineIcon: { width: 32, height: 44, alignItems: "center", justifyContent: "center" },
  inlineBar: { flex: 1 },
});
