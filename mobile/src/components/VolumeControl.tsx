/**
 * The PC's master volume: `useVolume`, also behind the Deck's Volume
 * widget, and `VolumeInline`, a thin bar under Music's transport.
 */
import * as Haptics from "expo-haptics";
import { Volume, Volume1, Volume2, VolumeX } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, View, type ColorValue } from "react-native";
import { Slider } from "@/components/Slider";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { useColors } from "@/theme";

/** At most one `volume.set` per this many ms while dragging. */
const SEND_EVERY = 60;

export function useVolume() {
  const volume = useTopic("volume");
  const { call, status } = useLink();
  const live = status.state === "connected" && !!volume?.available;
  // While the finger is down the bar leads; the PC's echoes would make it jump.
  const [local, setLocal] = useState<number | null>(null);
  const last = useRef(0);
  const queued = useRef<ReturnType<typeof setTimeout> | null>(null);
  const release = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (queued.current) clearTimeout(queued.current);
      if (release.current) clearTimeout(release.current);
    },
    [],
  );

  const send = (v: number, now = false) => {
    if (queued.current) clearTimeout(queued.current);
    const wait = now ? 0 : Math.max(0, SEND_EVERY - (Date.now() - last.current));
    queued.current = setTimeout(() => {
      last.current = Date.now();
      call("volume.set", { level: v }).catch(() => {});
    }, wait);
  };

  const level = local ?? volume?.level ?? 0;
  return {
    volume,
    live,
    level,
    percent: Math.round(level * 100),
    muted: !!volume?.muted,
    onChange: (v: number) => {
      if (release.current) clearTimeout(release.current);
      setLocal(v);
      send(v);
    },
    onCommit: (v: number) => {
      send(v, true);
      // Hold the local value a moment so the last echo lands first.
      setLocal(v);
      if (release.current) clearTimeout(release.current);
      release.current = setTimeout(() => setLocal(null), 400);
    },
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
