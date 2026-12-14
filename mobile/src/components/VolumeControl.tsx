/**
 * The PC's master volume, in two looks: `tile`, an island tile for the Deck
 * (black in both appearances, a wide bar to drag or tap anywhere on), and
 * `inline`, a thin bar under Music's transport as in a music player.
 */
import * as Haptics from "expo-haptics";
import { Volume, Volume1, Volume2, VolumeX } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View, type ColorValue } from "react-native";
import { Slider } from "@/components/Slider";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { island, type, useColors } from "@/theme";

/** At most one `volume.set` per this many ms while dragging. */
const SEND_EVERY = 60;

function useVolume() {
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

function iconFor(percent: number, muted: boolean) {
  return muted || percent === 0 ? VolumeX : percent < 34 ? Volume : percent < 67 ? Volume1 : Volume2;
}

export function VolumeTile() {
  const { t } = useTranslation();
  const v = useVolume();
  if (!v.volume) return null;
  const Icon = iconFor(v.percent, v.muted);
  const valueText = v.muted ? t("sound.muted") : t("sound.percent", { value: v.percent });
  return (
    <View style={[s.tile, !v.live && s.dim]}>
      <View style={s.head}>
        <Icon size={28} color={v.muted ? island.fg3 : island.fg} />
        <Text style={[s.tileTitle]}>{t("sound.volume")}</Text>
        <Text style={[s.percent, v.muted && { color: island.fg3 }]} accessibilityElementsHidden importantForAccessibility="no">
          {v.volume.available ? (v.muted ? t("sound.muted") : `${v.percent}%`) : "–"}
        </Text>
      </View>
      <Slider
        value={v.level}
        onChange={v.onChange}
        onCommit={v.onCommit}
        height={52}
        fill={v.muted ? island.fg3 : island.fg}
        track={island.fill}
        disabled={!v.live}
        accessibilityLabel={t("sound.volume")}
        accessibilityValue={v.volume.available ? valueText : t("sound.unavailable")}
      />
      <Pressable
        onPress={v.toggleMute}
        disabled={!v.live}
        accessibilityRole="switch"
        accessibilityLabel={t("sound.mute")}
        accessibilityState={{ checked: v.muted, disabled: !v.live }}
        style={({ pressed }) => [s.mute, { backgroundColor: v.muted ? island.fg : island.fill, opacity: pressed ? 0.7 : 1 }]}
      >
        <VolumeX size={20} color={v.muted ? island.bg : island.fg} />
        <Text style={[type.headline, { color: v.muted ? island.bg : island.fg }]}>{v.muted ? t("sound.unmute") : t("sound.mute")}</Text>
      </Pressable>
    </View>
  );
}

/** For Music: mute button, bar, loud icon. `fill` follows the cover's tint. */
export function VolumeInline({ fill }: { fill: ColorValue }) {
  const { t } = useTranslation();
  const c = useColors();
  const v = useVolume();
  if (!v.volume?.available) return null;
  const Icon = iconFor(v.percent, v.muted);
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
  tile: { backgroundColor: island.bg, borderRadius: 28, padding: 20, gap: 16, width: "100%", maxWidth: 560, alignSelf: "center" },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  tileTitle: { ...type.headline, color: island.fg2, flex: 1 },
  percent: { color: island.fg, fontSize: 34, fontWeight: "600", fontVariant: ["tabular-nums"] },
  mute: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 50, borderRadius: 14 },
  inline: { flexDirection: "row", alignItems: "center", gap: 4 },
  inlineIcon: { width: 32, height: 44, alignItems: "center", justifyContent: "center" },
  inlineBar: { flex: 1 },
});
