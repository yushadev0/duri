/**
 * What's playing on the PC: the island's Music, at phone size. Cover, title,
 * a seekable position, the transport, and the player switcher; the page is
 * tinted with the cover's accent (worked out on the PC, see remote/accent.rs).
 */
import { currentPosition, sourceName, type MusicState } from "@duri/protocol";
import * as Haptics from "expo-haptics";
import { useHeaderHeight } from "expo-router/react-navigation";
import { ChevronDown, Music, Pause, Play, SkipBack, SkipForward } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActionSheetIOS, Alert, Image, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PcGate } from "@/components/PcGate";
import { Slider } from "@/components/Slider";
import { VolumeInline } from "@/components/VolumeControl";
import { Empty, IslandTile } from "@/components/ui";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { accents, type, useColors } from "@/theme";

function clock(ms: number) {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Re-renders twice a second while `on`. */
function useTicker(on: boolean) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => setTick((n) => n + 1), 500);
    return () => clearInterval(timer);
  }, [on]);
}

export default function MusicScreen() {
  const { t } = useTranslation();
  const c = useColors();
  const state = useTopic("music.state");
  const artwork = useTopic("music.artwork");
  const { status, pc } = useLink();
  // The navigation bar is clear, so the cover's tint fills the whole screen.
  const header = useHeaderHeight();
  const accent = artwork?.trackKey === state?.trackKey ? artwork?.accent : undefined;

  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={[s.fill, { backgroundColor: c.background, paddingTop: header }]}>
      {accent && state?.available && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: accent, opacity: c.dark ? 0.2 : 0.14 }]} />
      )}
      <PcGate has={!!state}>
        {state?.available ? (
          <NowPlaying state={state} cover={artwork?.trackKey === state.trackKey ? artwork.dataUrl : null} accent={accent} live={status.state === "connected"} />
        ) : (
          <Empty
            icon={<IslandTile><Music size={30} color={accents.music} /></IslandTile>}
            title={t("music.nothingTitle")}
            text={t("music.nothingText", { name: pc?.name ?? "" })}
          />
        )}
      </PcGate>
    </SafeAreaView>
  );
}

function NowPlaying({ state, cover, accent, live }: { state: MusicState; cover: string | null; accent?: string; live: boolean }) {
  const { t } = useTranslation();
  const c = useColors();
  const { call, clockOffset } = useLink();
  const { width, height } = useWindowDimensions();
  useTicker(state.playing && live);
  // A seek shows where it went until the PC reports the new position.
  const [seek, setSeek] = useState<{ ms: number; from: number } | null>(null);
  const [scrub, setScrub] = useState<number | null>(null);
  useEffect(() => {
    if (!seek) return;
    if (state.positionUpdatedAt !== seek.from) return setSeek(null);
    const timer = setTimeout(() => setSeek(null), 2000);
    return () => clearTimeout(timer);
  }, [seek, state.positionUpdatedAt]);

  const wide = width >= 700 && width > height * 1.1;
  const coverSize = Math.round(wide ? Math.min(height * 0.62, width * 0.4) : Math.min(width - 64, height * 0.4, 440));
  const duration = state.durationMs;
  const position = scrub !== null ? scrub * duration : seek ? seek.ms : currentPosition(state, Date.now(), clockOffset);
  const fill = c.dark && accent ? accent : (c.label as string);

  const act = (command: "toggle" | "next" | "prev") => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    call("music.control", { command }).catch(() => {});
  };

  const chooseSource = () => {
    const keys = state.sources;
    const names = keys.map(sourceName);
    const pick = (i: number) => call("music.select", { sourceAppId: keys[i] }).catch(() => {});
    if (Platform.OS === "ios") {
      ActionSheetIOS.showActionSheetWithOptions(
        { title: t("music.chooseSource"), options: [...names, t("pc.cancel")], cancelButtonIndex: names.length },
        (i) => i < names.length && pick(i),
      );
    } else {
      Alert.alert(t("music.chooseSource"), undefined, [
        ...names.slice(0, 2).map((name, i) => ({ text: name, onPress: () => pick(i) })),
        { text: t("pc.cancel"), style: "cancel" as const },
      ]);
    }
  };

  const playLabel = state.playing ? t("music.pause") : t("music.play");
  const PlayIcon = state.playing ? Pause : Play;

  return (
    <View style={[s.body, wide && s.bodyWide, !live && s.dim]}>
      <View style={[s.cover, { width: coverSize, height: coverSize }]} accessibilityLabel={t("music.cover")} accessible>
        {cover ? (
          <Image source={{ uri: cover }} style={s.coverImage} resizeMode="cover" />
        ) : (
          <View style={[s.coverImage, s.coverEmpty]}>
            <Music size={coverSize * 0.3} color={accent ?? accents.music} />
          </View>
        )}
      </View>

      <View style={[s.info, wide && s.infoWide]}>
        <View style={s.titles}>
          <Text style={[type.title, { color: c.label }]} numberOfLines={2}>
            {state.title}
          </Text>
          {!!state.artist && (
            <Text style={[type.body, { color: c.secondaryLabel }]} numberOfLines={1}>
              {state.artist}
            </Text>
          )}
          {state.sources.length > 1 ? (
            <Pressable
              onPress={chooseSource}
              disabled={!live}
              accessibilityRole="button"
              accessibilityLabel={t("music.source", { name: sourceName(state.sourceAppId) })}
              accessibilityHint={t("music.chooseSource")}
              hitSlop={8}
              style={({ pressed }) => [s.source, { backgroundColor: c.fill, opacity: pressed ? 0.6 : 1 }]}
            >
              <Text style={[type.footnote, { color: c.label }]}>{sourceName(state.sourceAppId)}</Text>
              <ChevronDown size={14} color={c.secondaryLabel as string} />
            </Pressable>
          ) : (
            <Text style={[type.footnote, { color: c.secondaryLabel }]}>{sourceName(state.sourceAppId)}</Text>
          )}
        </View>

        {duration > 0 && (
          <View>
            <Slider
              value={duration ? position / duration : 0}
              onChange={setScrub}
              onCommit={(v) => {
                setScrub(null);
                const ms = Math.round(v * duration);
                setSeek({ ms, from: state.positionUpdatedAt });
                call("music.seek", { positionMs: ms }).catch(() => setSeek(null));
              }}
              height={6}
              fill={fill}
              track={c.fill}
              disabled={!state.canSeek || !live}
              accessibilityLabel={t("music.position")}
              accessibilityValue={t("music.positionValue", { elapsed: clock(position), total: clock(duration) })}
              step={Math.min(1, 10_000 / duration)}
            />
            <View style={s.times}>
              <Text style={[s.time, { color: c.secondaryLabel }]}>{clock(position)}</Text>
              <Text style={[s.time, { color: c.secondaryLabel }]}>-{clock(duration - position)}</Text>
            </View>
          </View>
        )}

        <View style={s.controls}>
          <Control label={t("music.previous")} disabled={!state.canPrev || !live} onPress={() => act("prev")}>
            <SkipBack size={34} color={c.label as string} fill={c.label as string} />
          </Control>
          <Control label={playLabel} disabled={!state.canToggle || !live} onPress={() => act("toggle")} big>
            <PlayIcon size={52} color={c.label as string} fill={c.label as string} />
          </Control>
          <Control label={t("music.next")} disabled={!state.canNext || !live} onPress={() => act("next")}>
            <SkipForward size={34} color={c.label as string} fill={c.label as string} />
          </Control>
        </View>

        <VolumeInline fill={fill} />
      </View>
    </View>
  );
}

function Control({ label, disabled, onPress, big, children }: { label: string; disabled: boolean; onPress(): void; big?: boolean; children: React.ReactNode }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [big ? s.controlBig : s.control, { opacity: disabled ? 0.3 : pressed ? 0.5 : 1, transform: [{ scale: pressed ? 0.92 : 1 }] }]}
    >
      {children}
    </Pressable>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  body: { flex: 1, alignItems: "center", justifyContent: "center", gap: 28, paddingHorizontal: 32, paddingBottom: 16 },
  bodyWide: { flexDirection: "row", gap: 48 },
  dim: { opacity: 0.5 },
  cover: {
    borderRadius: 18,
    backgroundColor: "#000",
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  },
  coverImage: { width: "100%", height: "100%", borderRadius: 18 },
  coverEmpty: { alignItems: "center", justifyContent: "center" },
  info: { alignSelf: "stretch", gap: 22, maxWidth: 520, width: "100%" },
  infoWide: { flex: 1, alignSelf: "center" },
  titles: { gap: 4, alignItems: "flex-start" },
  source: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6, paddingHorizontal: 10, minHeight: 28, borderRadius: 14 },
  times: { flexDirection: "row", justifyContent: "space-between", marginTop: -6 },
  time: { ...type.footnote, fontVariant: ["tabular-nums"] },
  controls: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 36 },
  control: { width: 64, height: 64, alignItems: "center", justifyContent: "center" },
  controlBig: { width: 80, height: 80, alignItems: "center", justifyContent: "center" },
});
