/**
 * The Deck's App Volumes widget: the PC's volume mixer, each app with its
 * own level and mute. The apps come while one of these is on the Deck
 * (`audio.apps`, src-tauri/src/apps/mixer.rs).
 */
import type { MixerApp, Topic, Topics } from "@duri/protocol";
import * as Haptics from "expo-haptics";
import { AppWindow, AudioLines, Bell, VolumeX } from "lucide-react-native";
import { useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Image, StyleSheet, View } from "react-native";
import { Slider } from "@/components/Slider";
import { useLevel } from "@/components/useLevel";
import { useAppIcon } from "@/link/appIcons";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { accents, tileStyles, type, useTile } from "@/theme";
import { DeckContext } from "./context";
import type { Size } from "./grid";
import { LevelTile } from "./LevelTile";
import { orderApps, type Options } from "./options";
import { T } from "./T";
import { Tap } from "./Tap";

export const MIXER_COLOR = accents.video;
const ROW = 44;
const ROW_GAP = 4;

/** An on-demand topic, subscribed while the component is there. */
export function useWanted<K extends Topic>(topic: K): Topics[K] | undefined {
  const { want } = useLink();
  useEffect(() => want(topic), [want, topic]);
  return useTopic(topic);
}

/** A PC that sends nothing this long after connecting has no such topic yet. */
const OLD_PC_AFTER = 2500;

/** `useWanted` for a topic newer than some PCs: `old` once a connected PC has sent nothing for a while. */
export function useNewTopic<K extends Topic>(topic: K): { data: Topics[K] | undefined; live: boolean; old: boolean } {
  const data = useWanted(topic);
  const live = useLink().status.state === "connected";
  const [old, setOld] = useState(false);
  const waiting = live && data === undefined;
  useEffect(() => {
    setOld(false);
    if (!waiting) return;
    const timer = setTimeout(() => setOld(true), OLD_PC_AFTER);
    return () => clearTimeout(timer);
  }, [waiting]);
  return { data, live, old: old && waiting };
}

/** Windows' own sounds come without a name. */
export function useAppName() {
  const { t } = useTranslation();
  return (app: { id: string; name: string }) => (app.id === "system" ? t("deck.mixer.system") : app.name);
}

export function AppIcon({ id, size }: { id: string; size: number }) {
  const tile = useTile();
  const icon = useAppIcon(id);
  if (icon) return <Image source={{ uri: icon }} style={{ width: size, height: size }} resizeMode="contain" />;
  const Icon = id === "system" ? Bell : AppWindow;
  return <Icon size={Math.round(size * 0.8)} color={tile.fg2} />;
}

interface Shown {
  id: string;
  name: string;
  /** Null for the chosen app while it isn't running. */
  app: MixerApp | null;
}

function useApp({ id, name, app }: Shown) {
  const { t } = useTranslation();
  const { call, status } = useLink();
  const level = useLevel(app?.level ?? 0, (v) => {
    call("audio.setLevel", { id, level: v }).catch(() => {});
  });
  const label = useAppName()({ id, name });
  const live = status.state === "connected" && !!app;
  const muted = !!app?.muted;
  const value = !app ? t("deck.mixer.closed") : muted ? t("sound.muted") : `${level.percent}%`;
  const spoken = !app ? t("deck.mixer.closed") : muted ? t("sound.muted") : t("sound.percent", { value: level.percent });
  return {
    ...level,
    id,
    label,
    live,
    muted,
    value,
    spoken,
    muteLabel: `${label}, ${muted ? t("sound.unmute") : t("sound.mute")}, ${spoken}`,
    toggleMute: live
      ? () => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          call("audio.setMuted", { id, muted: !muted }).catch(() => {});
        }
      : undefined,
  };
}

function Level({ a, height }: { a: ReturnType<typeof useApp>; height: number }) {
  const tile = useTile();
  const { hold } = useContext(DeckContext);
  return (
    <Slider
      value={a.level}
      onChange={a.onChange}
      onCommit={a.onCommit}
      onActive={hold}
      height={height}
      fill={a.muted ? tile.fg3 : tile.level}
      track={tile.fill}
      disabled={!a.live}
      accessibilityLabel={a.label}
      accessibilityValue={a.spoken}
    />
  );
}

/** One of several: icon (mutes), bar, percent. */
function AppRow(props: Shown) {
  const s = useS();
  const tile = useTile();
  const a = useApp(props);
  return (
    <View style={[s.row, !a.live && s.dim]}>
      <Tap label={a.muteLabel} onPress={a.toggleMute} style={s.mute}>
        <View style={a.muted && s.off}>
          <AppIcon id={a.id} size={30} />
        </View>
      </Tap>
      <View style={s.grow}>
        <Level a={a} height={26} />
      </View>
      <View style={s.percent}>
        {a.muted ? (
          <VolumeX size={18} color={tile.fg2} />
        ) : (
          <T style={s.small} numberOfLines={1} maxFontSizeMultiplier={1}>
            {a.percent}
          </T>
        )}
      </View>
    </View>
  );
}

function OneApp({ size, height, ...shown }: Shown & { size: Size; height: number }) {
  const s = useS();
  const { t } = useTranslation();
  const a = useApp(shown);
  if (size === "1x1") {
    return (
      <LevelTile level={a.level} muted={a.muted} live={a.live} onChange={a.onChange} onCommit={a.onCommit}>
        <Tap
          label={a.label}
          hint={a.live ? (a.muted ? t("sound.unmute") : t("sound.mute")) : undefined}
          adjust={a.live ? { value: a.spoken, by: (step) => a.onCommit(Math.min(1, Math.max(0, a.level + step))) } : undefined}
          onPress={a.toggleMute}
          style={[s.center, !a.live && s.dim]}
        >
          <View style={a.muted && s.off}>
            <AppIcon id={a.id} size={Math.round(height * 0.36)} />
          </View>
          <T style={s.name} numberOfLines={1}>
            {a.label}
          </T>
          <T style={s.sub} numberOfLines={1}>
            {a.value}
          </T>
        </Tap>
      </LevelTile>
    );
  }
  return (
    <View style={[s.pad, s.middle, !a.live && s.dim]}>
      <View style={s.row}>
        <Tap label={a.muteLabel} onPress={a.toggleMute} style={s.mute}>
          <View style={a.muted && s.off}>
            <AppIcon id={a.id} size={28} />
          </View>
        </Tap>
        <T style={[s.title, s.grow]} numberOfLines={1}>
          {a.label}
        </T>
        <T style={s.value} numberOfLines={1}>
          {a.value}
        </T>
      </View>
      <Level a={a} height={36} />
    </View>
  );
}

export function MixerWidget({ size, height, options }: { size: Size; height: number; options?: Options }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const apps = orderApps(useWanted("audio.apps") ?? [], options?.app);
  if (!apps.length) {
    return (
      <View style={[s.center, s.padSides, s.dim]} accessible>
        <AudioLines size={26} color={tile.tint(MIXER_COLOR)} />
        <T style={[s.sub, s.textCenter]} numberOfLines={2}>
          {t(size === "1x1" ? "deck.widgets.mixer" : "deck.mixer.none")}
        </T>
      </View>
    );
  }
  if (size !== "2x2") return <OneApp key={apps[0].id} {...apps[0]} size={size} height={height} />;
  const room = Math.max(1, Math.floor((height - 24 + ROW_GAP) / (ROW + ROW_GAP)));
  return (
    <View style={[s.pad, s.rows]}>
      {apps.slice(0, room).map((a) => (
        <AppRow key={a.id} {...a} />
      ))}
    </View>
  );
}

const useS = tileStyles((tile) => ({
  dim: { opacity: 0.5 },
  off: { opacity: 0.35 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3, paddingHorizontal: 8 },
  padSides: { paddingHorizontal: 12 },
  textCenter: { textAlign: "center" },
  pad: { flex: 1, padding: 12 },
  middle: { justifyContent: "center" },
  rows: { gap: ROW_GAP },
  row: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 36 },
  grow: { flex: 1, minWidth: 0 },
  mute: { width: 36, height: ROW, alignItems: "center", justifyContent: "center", marginVertical: -4 },
  percent: { width: 28, alignItems: "flex-end" },
  name: { ...type.footnote, fontWeight: "600", color: tile.fg },
  title: { ...type.subhead, fontWeight: "600", color: tile.fg },
  sub: { ...type.footnote, color: tile.fg2 },
  small: { ...type.footnote, fontWeight: "600", color: tile.fg, fontVariant: ["tabular-nums"] },
  value: { ...type.headline, color: tile.fg, fontVariant: ["tabular-nums"] },
}));
