/**
 * The Deck's Lyrics widget: the line being sung, with the ones around it,
 * over the song's cover, blurred. With a Music widget right under it the two
 * are drawn as one (grid.ts › joinedTo, `Backdrop`).
 */
import { indexAt, type Timeline } from "@duri/idle";
import type { MusicState } from "@duri/protocol";
import { router } from "expo-router";
import { MicVocal } from "lucide-react-native";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Easing, Image, StyleSheet, View } from "react-native";
import { useLyrics } from "@/idle/lyrics";
import { useReduceMotion } from "@/idle/MusicPage";
import { usePosition } from "@/idle/position";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { accents, island, tileStyles, type, useTile } from "@/theme";
import type { Join, Size } from "./grid";
import type { Options } from "./options";
import { T } from "./T";
import { Tap } from "./Tap";

const GLIDE_MS = 500;
/** Lines that are there before and after the one being sung. */
const AROUND = 4;

/** The cover, blurred and dark enough for white text: at most #595959 over a white one, 7:1. `join`: this is one part of it. */
export function Backdrop({ cover, width, height, join }: { cover: string; width: number; height: number; join?: Join }) {
  const full = join?.full ?? height;
  return (
    <View style={{ position: "absolute", left: 0, top: -(join?.from ?? 0), width: width + 1, height: full + 1 }} pointerEvents="none">
      <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} blurRadius={40} resizeMode="cover" />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.65)" }]} />
    </View>
  );
}

/** The song's cover and colour, when they are this song's. */
export function useCover(state: MusicState | undefined) {
  const artwork = useTopic("music.artwork");
  const mine = !!state && artwork?.trackKey === state.trackKey;
  return { cover: mine ? artwork.dataUrl : null, accent: mine ? artwork.accent : accents.music };
}

export function LyricsWidget({ size, width, height, join, options }: { options?: Options; size: Size; width: number; height: number; join?: Join }) {
  const { t } = useTranslation();
  const { status } = useLink();
  const state = useTopic("music.state");
  const { cover: picture, accent } = useCover(state);
  const cover = options?.background === "theme" ? null : picture;
  const own = useTile();
  const tile = cover ? island : own;
  const s = useS(tile);
  const lyrics = useLyrics(state, true);
  const playing = !!state?.available && !!state.title;
  const timeline = lyrics.kind === "ready" ? lyrics.timeline : null;

  let note = "";
  if (!playing) note = t("music.nothingTitle");
  else if (lyrics.kind === "instrumental") note = t("idle.instrumental");
  else if (lyrics.kind === "error") note = t("idle.lyricsError");
  else if (lyrics.kind === "none" || (timeline && !timeline.synced)) note = t("idle.noLyrics");
  else if (!timeline) note = t("idle.lyricsLoading");

  return (
    <Tap label={playing ? t("idle.nowPlaying", { title: state.title, artist: state.artist }) : note} hint={t("music.open")} onPress={() => router.push("/music")} style={[s.fill, status.state !== "connected" && s.dim]}>
      {cover && <Backdrop cover={cover} width={width} height={height} join={join} />}
      {state && timeline?.synced ? (
        <Lines key={state.trackKey} state={state} timeline={timeline} size={size} height={height} color={tile.tint(accent)} white={!!cover} />
      ) : (
        <View style={s.center}>
          <MicVocal size={size === "2x2" ? 34 : 24} color={tile.tint(accent)} />
          {size !== "1x1" && (
            <T style={s.note} numberOfLines={2}>
              {note}
            </T>
          )}
        </View>
      )}
    </Tap>
  );
}

/** The list, gliding so the line being sung is in the middle (a third down on the largest size). */
function Lines({ state, timeline, size, height, color, white }: { state: MusicState; timeline: Timeline; size: Size; height: number; color: string; white: boolean }) {
  const own = useTile();
  const s = useS(white ? island : own);
  const reduceMotion = useReduceMotion();
  const at = usePosition(state, 200);
  const now = indexAt(timeline.lines, at);
  const [places, setPlaces] = useState<Record<number, { y: number; h: number }>>({});
  const y = useRef(new Animated.Value(0)).current;
  const started = useRef(false);
  const line = places[Math.max(0, now)];

  useEffect(() => {
    if (!line) return;
    const toValue = height * (size === "2x2" ? 0.4 : 0.5) - (line.y + line.h / 2);
    if (reduceMotion || !started.current) y.setValue(toValue);
    else Animated.timing(y, { toValue, duration: GLIDE_MS, easing: Easing.bezier(0.22, 1, 0.36, 1), useNativeDriver: true }).start();
    started.current = true;
  }, [line, height, size, reduceMotion, y]);

  return (
    <Animated.View style={[s.list, { opacity: line ? 1 : 0, transform: [{ translateY: y }] }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {timeline.lines.map((l, i) => {
        const away = Math.abs(i - now);
        return (
          <Line
            key={i}
            index={i}
            text={l.text || "♪"}
            size={size}
            // Far ones are there for their place in the list only.
            look={i === now ? "now" : away === 1 ? "near" : away <= AROUND ? "far" : "gone"}
            color={color}
            white={white}
            offset={y}
            viewport={height}
            onPlace={(y, h) => setPlaces((p) => (p[i]?.y === y && p[i]?.h === h ? p : { ...p, [i]: { y, h } }))}
          />
        );
      })}
    </Animated.View>
  );
}

const Line = memo(
  function Line({ text, size, look, color, white, offset, viewport, onPlace }: { index: number; offset: Animated.Value; viewport: number; text: string; size: Size; look: "now" | "near" | "far" | "gone"; color: string; white: boolean; onPlace(y: number, h: number): void }) {
    const own = useTile();
    const s = useS(white ? island : own);
    const [place, setPlace] = useState<{ y: number; h: number } | null>(null);
    // Faded where the tile's edge cuts it, on the native driver from what moves the list.
    const fade = useMemo(() => {
      if (!place) return 1;
      const { y, h } = place;
      return offset.interpolate({
        inputRange: [-y - h * 0.5, -y + 6, viewport - y - h - 6, viewport - y - h * 0.5].sort((a, b) => a - b),
        outputRange: [0, 1, 1, 0],
        extrapolate: "clamp",
      });
    }, [place, offset, viewport]);
    return (
      <Animated.View
        style={{ opacity: fade }}
        onLayout={(e) => {
          const { y, height: h } = e.nativeEvent.layout;
          setPlace((p) => (p?.y === y && p.h === h ? p : { y, h }));
          onPlace(y, h);
        }}
      >
        <T style={[size === "1x1" ? s.small : size === "2x1" ? s.line : s.big, s[look], look === "now" && { color }]}>{text}</T>
      </Animated.View>
    );
  },
  (a, b) => a.text === b.text && a.size === b.size && a.look === b.look && a.color === b.color && a.white === b.white && a.viewport === b.viewport,
);

const useS = tileStyles((tile) => ({
  fill: { flex: 1, alignSelf: "stretch", overflow: "hidden" },
  dim: { opacity: 0.5 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 16 },
  note: { ...type.footnote, color: tile.fg2, textAlign: "center" },
  // Out of the flow, so it is as tall as all its lines.
  list: { position: "absolute", left: 16, right: 16, top: 0 },
  // No change of size between lines: it would break them differently mid-glide.
  big: { fontSize: 19, lineHeight: 25, fontWeight: "700", color: tile.fg, paddingVertical: 4 },
  line: { fontSize: 17, lineHeight: 22, fontWeight: "700", color: tile.fg, paddingVertical: 3 },
  small: { fontSize: 13, lineHeight: 17, fontWeight: "700", color: tile.fg, paddingVertical: 3 },
  now: { opacity: 1 },
  near: { opacity: 0.6 },
  far: { opacity: 0.32 },
  gone: { opacity: 0 },
}));
