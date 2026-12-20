/**
 * Idle: the island at full size on the desk. Pages, swiped: the Desk (clock,
 * date, weather, now playing) and Music (the island's Idle Mode looks).
 * Always dark, the Desk page in its theme (red in Night Mode, on black), screen kept on, content drifting a pixel at
 * a time so OLED screens don't keep an image. A tap shows Done and the controls for a
 * moment; they fade by themselves.
 */
import { driftAt } from "@duri/idle";
import { useKeepAwake } from "expo-keep-awake";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import { AudioLines, Disc3, MicVocal, Pause, Play, SkipBack, SkipForward, Waypoints } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PixelRatio, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PlayerButton, PlayerSheet } from "@/components/Players";
import { Slider } from "@/components/Slider";
import { Scenery } from "@/components/Scenery";
import { useVolume, volumeIcon } from "@/components/VolumeControl";
import { MusicPage, shownLook, useReduceMotion } from "@/idle/MusicPage";
import { NightTint, useNight } from "@/idle/NightTint";
import { updateIdleSettings, useIdleSettings, type MusicLook } from "@/idle/settings";
import { useWeather } from "@/idle/weather";
import { AnalogClock, DateLine, DigitalClock, NowPlayingWidget, WeatherWidget, useNow } from "@/idle/widgets";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { useAppearance } from "@/appearance";
import { island, TileColors, tileStyles } from "@/theme";
import { idleLook } from "@/themes";

/** How far the content drifts each way (points), and how often it takes a one-pixel step. */
const DRIFT = 10;
const DRIFT_EVERY = 30_000;
/** Done and the controls fade after this long. */
const CHROME_MS = 4000;

/** From the time of day, so reopening Idle carries on instead of starting in the same place. */
function useDrift() {
  const now = useNow(DRIFT_EVERY);
  const scale = PixelRatio.get();
  const { x, y } = driftAt(Math.floor(now.getTime() / DRIFT_EVERY), Math.round(DRIFT * scale));
  return { x: x / scale, y: y / scale };
}

export default function Idle() {
  useKeepAwake();
  const { t } = useTranslation();
  const settings = useIdleSettings();
  const { pc } = useLink();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const drift = useDrift();
  const night = useNight();
  const [page, setPage] = useState(0);
  const [chrome, setChrome] = useState(true);
  /** A finger is on the song's progress. */
  const [held, setHeld] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const close = useCallback(() => setChoosing(false), []);
  const { app, idle } = useAppearance();
  // Night Mode is for a dark room: nothing lit that needn't be.
  const colors = night ? island : idleLook(idle === "same" ? app : idle);
  const hide = useRef<ReturnType<typeof setTimeout> | null>(null);
  const look = shownLook(settings.musicLook, useReduceMotion());

  const pages = settings.music && pc ? (["desk", "music"] as const) : (["desk"] as const);

  /** `stay`: a finger is on a control, so they don't fade under it. */
  const showChrome = (stay = false) => {
    setChrome(true);
    if (hide.current) clearTimeout(hide.current);
    hide.current = stay ? null : setTimeout(() => setChrome(false), CHROME_MS);
  };
  useEffect(() => {
    showChrome();
    return () => void (hide.current && clearTimeout(hide.current));
  }, []);

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => setPage(Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width)));

  return (
    <View style={s.fill}>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onScrollEnd} scrollEnabled={pages.length > 1 && !held}>
        {pages.map((p) => (
          <Pressable key={p} style={[s.page, { width }]} onPress={() => (chrome ? setChrome(false) : showChrome())} accessible={false}>
            {p === "desk" && (
              <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.solid }]}>{!night && <Scenery place="idle" />}</View>
            )}
            <View style={[s.grow, { transform: [{ translateX: drift.x }, { translateY: drift.y }] }]}>
              {p === "desk" ? (
                <TileColors value={colors}>
                  <DeskPage />
                </TileColors>
              ) : <MusicPage look={settings.musicLook} active={pages[page] === "music"} awake={chrome} night={night} hold={setHeld} />}
            </View>
          </Pressable>
        ))}
      </ScrollView>

      {/* Chrome: faded and untouchable while hidden. */}
      <View pointerEvents={chrome ? "box-none" : "none"} style={[StyleSheet.absoluteFill, { opacity: chrome ? 1 : 0 }]}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={t("idle.done")}
          style={({ pressed }) => [s.done, { top: insets.top + 12, left: insets.left + 16, opacity: pressed ? 0.6 : 1 }]}
        >
          <Text style={s.doneText}>{t("idle.done")}</Text>
        </Pressable>
        {pages[page] === "music" && <Transport bottom={insets.bottom + 44} />}
        {pages[page] === "music" && (look === "lyrics" || look === "cover") && <VolumeBar onUse={showChrome} />}
        {pages[page] === "music" && <LookPicker top={insets.top + 12} right={insets.right + 16} onUse={showChrome} />}
        {pages[page] === "music" && <Player top={insets.top + 72} right={insets.right + 16} onPress={() => setChoosing(true)} />}
        {pages.length > 1 && (
          <View style={[s.dots, { bottom: insets.bottom + 16 }]} accessibilityElementsHidden importantForAccessibility="no">
            {pages.map((p, i) => (
              <View key={p} style={[s.dot, { opacity: i === page ? 1 : 0.35 }]} />
            ))}
          </View>
        )}
      </View>

      {choosing && (
        <TileColors value={island}>
          <PlayerSheet onClose={close} />
        </TileColors>
      )}

      {/* Last, so it covers the controls too. */}
      {night && <NightTint />}
    </View>
  );
}

function DeskPage() {
  const d = useDesk();
  const { t } = useTranslation();
  const settings = useIdleSettings();
  const { pc, status } = useLink();
  const weather = useWeather(settings.weather);
  const music = useTopic("music.state");
  const now = useNow(settings.seconds ? 1000 : 60_000);
  const { width, height } = useWindowDimensions();
  const showMusic = settings.music && !!music?.available && !!music.title;
  const hasWidgets = weather.kind !== "off" || showMusic;
  const short = Math.min(width, height);
  const analog = settings.clock === "analog";
  const clockSize = analog
    ? Math.round(short * (hasWidgets ? 0.5 : 0.66))
    : Math.round(Math.min(width * (settings.seconds ? 0.17 : 0.24), height * (hasWidgets ? 0.24 : 0.32)));
  const wideRow = width >= 560;

  return (
    <View style={s.desk}>
      {analog ? <AnalogClock now={now} seconds={settings.seconds} size={clockSize} /> : <DigitalClock now={now} seconds={settings.seconds} size={clockSize} />}
      {settings.date && <DateLine now={now} size={analog ? 20 : Math.max(18, Math.round(clockSize * 0.14))} />}
      {hasWidgets && (
        <View style={[s.widgets, wideRow ? s.widgetsRow : s.widgetsColumn]}>
          <WeatherWidget state={weather} />
          {showMusic && <NowPlayingWidget />}
        </View>
      )}
      {pc && status.state !== "connected" && (
        <View style={s.pc}>
          <View style={d.pcDot} />
          <Text style={d.pcText}>{t("idle.offline")}</Text>
        </View>
      )}
    </View>
  );
}

const LOOKS: { id: Exclude<MusicLook, "auto">; Icon: typeof Waypoints }[] = [
  { id: "network", Icon: Waypoints },
  { id: "reactive", Icon: AudioLines },
  { id: "lyrics", Icon: MicVocal },
  { id: "cover", Icon: Disc3 },
];

/** The Music page's look, picked right there as on the PC; also in Settings › Idle. */
function LookPicker({ top, right, onUse }: { top: number; right: number; onUse(): void }) {
  const { t } = useTranslation();
  const { musicLook } = useIdleSettings();
  const reduceMotion = useReduceMotion();
  const shown = shownLook(musicLook, reduceMotion);
  return (
    <View style={[s.looks, { top, right }]} accessibilityRole="radiogroup" accessibilityLabel={t("idleSettings.musicLook")}>
      {LOOKS.map(({ id, Icon }) => {
        const on = shown === id;
        return (
          <Pressable
            key={id}
            onPress={() => {
              onUse();
              if (on) return;
              Haptics.selectionAsync().catch(() => {});
              updateIdleSettings({ musicLook: id });
            }}
            accessibilityRole="radio"
            accessibilityLabel={t(`idleSettings.${id}`)}
            accessibilityState={{ selected: on, checked: on }}
            style={({ pressed }) => [s.look, on && s.lookOn, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Icon size={20} color={on ? island.bg : island.fg} />
          </Pressable>
        );
      })}
    </View>
  );
}

/** The player on show, under the looks; tapped, the list to pin one. */
function Player({ top, right, onPress }: { top: number; right: number; onPress(): void }) {
  const { status } = useLink();
  const state = useTopic("music.state");
  if (!state || (!state.sources.length && !state.pinned)) return null;
  const live = status.state === "connected";
  return (
    <View style={[s.player, { top, right }, !live && s.off]}>
      <PlayerButton state={state} onPress={onPress} disabled={!live} color={island.fg} fill="rgba(28,28,30,0.92)" height={44} />
    </View>
  );
}

/** The PC's volume, with the controls on the Lyrics and Cover looks: above them on a phone, beside them where there is room. */
function VolumeBar({ onUse }: { onUse(stay?: boolean): void }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const v = useVolume();
  if (!v.volume?.available) return null;
  const Icon = volumeIcon(v.percent, v.muted);
  const spoken = v.muted ? t("sound.muted") : t("sound.percent", { value: v.percent });
  const bottom = insets.bottom + 44;
  // Half the screen, less half the transport and the margins.
  const beside = width / 2 - insets.right - 98 - 24 - 24;
  const place = beside >= 200 ? { right: insets.right + 24, bottom: bottom + 10, width: Math.min(320, beside) } : { alignSelf: "center" as const, bottom: bottom + 72 + 12, width: Math.min(360, width - 48) };
  return (
    <View style={[s.volume, place, !v.live && s.off]}>
      <Pressable
        onPress={() => {
          onUse();
          v.toggleMute();
        }}
        disabled={!v.live}
        accessibilityRole="switch"
        accessibilityLabel={t("sound.mute")}
        accessibilityState={{ checked: v.muted, disabled: !v.live }}
        style={({ pressed }) => [s.volumeIcon, { opacity: pressed ? 0.5 : 1 }]}
      >
        <Icon size={22} color={v.muted ? island.fg2 : island.fg} />
      </Pressable>
      <View style={s.volumeBar}>
        <Slider
          value={v.level}
          onChange={v.onChange}
          onCommit={(level) => {
            onUse();
            v.onCommit(level);
          }}
          onActive={onUse}
          height={10}
          fill={v.muted ? island.fg3 : island.fg}
          track="rgba(255,255,255,0.22)"
          disabled={!v.live}
          accessibilityLabel={t("sound.volume")}
          accessibilityValue={spoken}
        />
      </View>
      <Text style={s.volumeText} maxFontSizeMultiplier={1.2} numberOfLines={1} accessibilityElementsHidden importantForAccessibility="no">
        {v.percent}%
      </Text>
    </View>
  );
}

function Transport({ bottom }: { bottom: number }) {
  const { t } = useTranslation();
  const { call, status } = useLink();
  const state = useTopic("music.state");
  if (!state?.available) return null;
  const live = status.state === "connected";
  const act = (command: "toggle" | "next" | "prev") => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    call("music.control", { command }).catch(() => {});
  };
  const PlayIcon = state.playing ? Pause : Play;
  const button = (label: string, enabled: boolean, onPress: () => void, icon: React.ReactNode, big = false) => (
    <Pressable
      onPress={onPress}
      disabled={!enabled || !live}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [big ? s.ctlBig : s.ctl, { opacity: !enabled || !live ? 0.3 : pressed ? 0.5 : 1 }]}
    >
      {icon}
    </Pressable>
  );
  return (
    <View style={[s.transport, { bottom }]}>
      {button(t("music.previous"), state.canPrev, () => act("prev"), <SkipBack size={28} color={island.fg} fill={island.fg} />)}
      {button(state.playing ? t("music.pause") : t("music.play"), state.canToggle, () => act("toggle"), <PlayIcon size={40} color={island.fg} fill={island.fg} />, true)}
      {button(t("music.next"), state.canNext, () => act("next"), <SkipForward size={28} color={island.fg} fill={island.fg} />)}
    </View>
  );
}

const useDesk = tileStyles((tile) => ({
  pcDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: tile.accents.stop },
  pcText: { color: tile.fg2, fontSize: 15 },
}));

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: island.bg },
  grow: { flex: 1 },
  // Clipped, or the drift would let a strip of the next page show at the edge.
  page: { overflow: "hidden" },
  desk: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 24 },
  widgets: { marginTop: 36, gap: 28 },
  widgetsRow: { flexDirection: "row", alignItems: "center" },
  widgetsColumn: { alignItems: "flex-start" },
  pc: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 24 },
  done: { position: "absolute", minHeight: 44, paddingHorizontal: 18, borderRadius: 22, justifyContent: "center", backgroundColor: "rgba(255,255,255,0.14)" },
  doneText: { color: island.fg, fontSize: 17, fontWeight: "600" },
  dots: { position: "absolute", left: 0, right: 0, flexDirection: "row", justifyContent: "center", gap: 8 },
  dot: { width: 7, height: 7, borderRadius: 3.5, backgroundColor: island.fg },
  transport: { position: "absolute", left: 0, right: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 28 },
  // Dark enough to read on, over lyrics and a cover.
  volume: { position: "absolute", height: 52, flexDirection: "row", alignItems: "center", gap: 4, paddingLeft: 6, paddingRight: 16, borderRadius: 26, backgroundColor: "rgba(28,28,30,0.92)" },
  volumeIcon: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  volumeBar: { flex: 1 },
  volumeText: { width: 48, textAlign: "right", color: island.fg, fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
  off: { opacity: 0.5 },
  player: { position: "absolute" },
  looks: { position: "absolute", flexDirection: "row", gap: 4, padding: 4, borderRadius: 26, backgroundColor: "rgba(255,255,255,0.14)" },
  look: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  lookOn: { backgroundColor: island.fg },
  ctl: { width: 56, height: 56, alignItems: "center", justifyContent: "center", borderRadius: 28, backgroundColor: "rgba(0,0,0,0.35)" },
  ctlBig: { width: 72, height: 72, alignItems: "center", justifyContent: "center", borderRadius: 36, backgroundColor: "rgba(0,0,0,0.35)" },
});
