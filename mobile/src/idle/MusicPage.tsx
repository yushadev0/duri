/**
 * Idle's Music page: the island's Idle Mode looks on the desk.
 *   Network   lyrics as constellations, a circle breathing between lines
 *   Reactive  just the circle, larger, the background swelling with the sound
 *   Lyrics    the line being sung, the list gliding to it
 *   Cover     the artwork, large
 * Auto is Network, or Lyrics under Reduce Motion, as on the PC. Which look
 * shows when a song has no lyrics follows MusicIdle.tsx on the PC too.
 */
import { currentPosition, type MusicState } from "@duri/protocol";
import { Music } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { AccessibilityInfo, Animated, Image, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { accents, island } from "@/theme";
import { Constellation } from "./Constellation";
import { useLyrics, type LyricsStatus } from "./lyrics";
import { LyricsLook } from "./LyricsLook";
import { useRest } from "./rest";
import type { MusicLook } from "./settings";
import { FlipCover } from "./Vinyl";

/** The look a setting stands for: Auto is Network, or Lyrics under Reduce Motion. */
export const shownLook = (look: MusicLook, reduceMotion: boolean) => (look === "auto" ? (reduceMotion ? "lyrics" : "network") : look);

export function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => sub.remove();
  }, []);
  return reduce;
}

function useTick(ms: number, on: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(timer);
  }, [ms, on]);
}

/**
 * `active`: the page is on screen (animations and the sound meter run only then).
 * `awake`: the controls are shown, so nothing dims (rest.ts).
 * `night`: black behind the cover and lyrics, not a glow in a dark room.
 */
export function MusicPage({ look, active, awake, night }: { look: MusicLook; active: boolean; awake: boolean; night: boolean }) {
  const { t } = useTranslation();
  const { want } = useLink();
  const state = useTopic("music.state");
  const artwork = useTopic("music.artwork");
  const reduceMotion = useReduceMotion();
  const variant = shownLook(look, reduceMotion);
  const lyrics = useLyrics(state, variant === "network" || variant === "lyrics");
  const timeline = lyrics.kind === "ready" ? lyrics.timeline : null;
  const available = !!state?.available && !!state.title;

  // The PC's meter runs only while a look here follows the sound.
  const listens = active && available && (variant === "network" || variant === "reactive");
  useEffect(() => (listens ? want("audio.level") : undefined), [listens, want]);

  const mine = !!state && artwork?.trackKey === state.trackKey;
  const cover = mine ? artwork.dataUrl : null;
  const rest = useRest({ cover, playing: !!state?.playing, active, awake });

  if (!state || !available) {
    return (
      <View style={s.center}>
        <Music size={48} color={accents.music} />
        <Text style={s.empty}>{t("music.nothingTitle")}</Text>
      </View>
    );
  }
  const accent = mine ? artwork.accent : accents.music;

  let stage: React.ReactNode;
  if (variant === "reactive" || (variant === "network" && !timeline)) {
    // Just the sound: also Network's look while there are no lyrics to draw.
    stage = (
      <>
        <Constellation timeline={null} accent={accent} reduceMotion={reduceMotion} active={active} size={variant === "reactive" ? 1.35 : 1} backdrop={variant === "reactive"} />
        <Caption state={state} accent={accent} note={variant === "network" ? lyricsNote(lyrics, t) : undefined} />
      </>
    );
  } else if (variant === "cover" || !timeline) {
    stage = (
      <Animated.View style={[s.fill, { opacity: rest.still }]}>
        <CoverLook state={state} cover={cover} accent={accent} reduceMotion={reduceMotion} note={variant === "cover" ? undefined : lyricsNote(lyrics, t)} />
      </Animated.View>
    );
  } else if (variant === "lyrics" || !timeline.synced) {
    stage = <LyricsLook state={state} timeline={timeline} cover={cover} accent={accent} reduceMotion={reduceMotion} dim={rest.still} />;
  } else {
    stage = (
      <>
        <Constellation timeline={timeline} accent={accent} reduceMotion={reduceMotion} active={active} />
        <Caption state={state} accent={accent} />
      </>
    );
  }

  const blurred = cover && !night && (variant === "cover" || variant === "lyrics");
  return (
    <Animated.View style={[s.fill, { opacity: rest.all }]} onTouchStart={rest.touch}>
      {blurred && (
        <Animated.View style={[s.behind, { opacity: rest.still }]}>
          <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} blurRadius={60} resizeMode="cover" />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.62)" }]} />
        </Animated.View>
      )}
      {stage}
    </Animated.View>
  );
}

function lyricsNote(lyrics: LyricsStatus, t: (k: string) => string): string | undefined {
  switch (lyrics.kind) {
    case "loading":
      return t("idle.lyricsLoading");
    case "instrumental":
      return t("idle.instrumental");
    case "none":
      return t("idle.noLyrics");
    case "error":
      return t("idle.lyricsError");
    default:
      return undefined;
  }
}

function Progress({ state, accent }: { state: MusicState; accent: string }) {
  const { clockOffset } = useLink();
  useTick(1000, state.playing);
  if (!state.durationMs) return null;
  const share = currentPosition(state, Date.now(), clockOffset) / state.durationMs;
  return (
    <View style={s.track} accessibilityElementsHidden importantForAccessibility="no">
      <View style={[s.trackFill, { width: `${share * 100}%`, backgroundColor: accent }]} />
    </View>
  );
}

/** The song in a corner, under the Network and Reactive looks. */
function Caption({ state, accent, note }: { state: MusicState; accent: string; note?: string }) {
  return (
    <View style={s.caption} pointerEvents="none" accessible accessibilityLabel={`${state.title}${state.artist ? `, ${state.artist}` : ""}`}>
      <Text style={s.captionTitle} numberOfLines={1}>
        {state.title}
      </Text>
      {!!state.artist && (
        <Text style={[s.captionArtist, { color: accent }]} numberOfLines={1}>
          {state.artist}
        </Text>
      )}
      {note && <Text style={s.note}>{note}</Text>}
    </View>
  );
}

function CoverLook({ state, cover, accent, reduceMotion, note }: { state: MusicState; cover: string | null; accent: string; reduceMotion: boolean; note?: string }) {
  const { width, height } = useWindowDimensions();
  const wide = width > height;
  const size = Math.round(wide ? Math.min(height * 0.62, width * 0.4) : Math.min(width * 0.78, height * 0.45));
  return (
    <View style={[s.center, wide && s.row]}>
      <View style={[s.cover, { width: size, height: size }]}>
        <FlipCover size={size} cover={cover} accent={accent} state={state} reduceMotion={reduceMotion} />
      </View>
      <View style={[s.meta, wide ? s.metaWide : { width: size }]}>
        <Text style={s.title} numberOfLines={2}>
          {state.title}
        </Text>
        {!!state.artist && (
          <Text style={[s.artist, { color: accent }]} numberOfLines={1}>
            {state.artist}
          </Text>
        )}
        <Progress state={state} accent={accent} />
        {note && <Text style={s.note}>{note}</Text>}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  // Past the edges, so Idle's drift (10 points each way) never uncovers them.
  behind: { position: "absolute", top: -12, right: -12, bottom: -12, left: -12 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 28, padding: 32 },
  row: { flexDirection: "row", gap: 56 },
  empty: { color: island.fg2, fontSize: 20, fontWeight: "500" },
  cover: { shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 30, shadowOffset: { width: 0, height: 12 }, elevation: 16 },
  coverImage: { width: "100%", height: "100%", borderRadius: 20 },
  coverEmpty: { alignItems: "center", justifyContent: "center", backgroundColor: "#111" },
  meta: { gap: 6 },
  metaWide: { flex: 1, maxWidth: 480 },
  title: { color: island.fg, fontSize: 28, fontWeight: "700" },
  artist: { fontSize: 20, fontWeight: "500" },
  note: { color: island.fg2, fontSize: 15, marginTop: 6 },
  track: { height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.18)", overflow: "hidden", marginTop: 16 },
  trackFill: { height: "100%" },
  caption: { position: "absolute", left: 32, right: 32, bottom: 40 },
  captionTitle: { color: island.fg, fontSize: 17, fontWeight: "600" },
  captionArtist: { fontSize: 15, fontWeight: "500" },
});
