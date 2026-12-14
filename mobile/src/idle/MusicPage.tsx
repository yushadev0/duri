/**
 * Idle's Music page, the island's Idle Mode on the desk. Two looks for now:
 * Cover (the artwork, large, over a blurred copy of itself) and Lyrics (the
 * line being sung, big, with the lines around it). Auto shows the lyrics
 * when the song has synced ones, else the cover.
 */
import { indexAt } from "@duri/idle";
import { currentPosition, type MusicState } from "@duri/protocol";
import { Music } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Image, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { accents, island } from "@/theme";
import { useLyrics } from "./lyrics";
import type { MusicLook } from "./settings";

function useTick(ms: number, on: boolean) {
  const [, set] = useState(0);
  useEffect(() => {
    if (!on) return;
    const timer = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(timer);
  }, [ms, on]);
}

export function MusicPage({ look }: { look: MusicLook }) {
  const { t } = useTranslation();
  const state = useTopic("music.state");
  const artwork = useTopic("music.artwork");
  const lyrics = useLyrics(state, look !== "cover");
  const { width, height } = useWindowDimensions();

  if (!state?.available || !state.title) {
    return (
      <View style={s.center}>
        <Music size={48} color={accents.music} />
        <Text style={s.empty}>{t("music.nothingTitle")}</Text>
      </View>
    );
  }
  const mine = artwork?.trackKey === state.trackKey;
  const cover = mine ? artwork.dataUrl : null;
  const accent = mine ? artwork.accent : accents.music;
  const showLyrics = look !== "cover" && lyrics.kind === "ready" && lyrics.timeline.synced;

  return (
    <View style={s.fill}>
      {cover && (
        <>
          <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} blurRadius={60} resizeMode="cover" />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.62)" }]} />
        </>
      )}
      {showLyrics && lyrics.kind === "ready" ? (
        <LyricsLook state={state} lines={lyrics.timeline.lines} accent={accent} />
      ) : (
        <CoverLook state={state} cover={cover} accent={accent} wide={width > height} note={look === "lyrics" ? lyricsNote(lyrics.kind, t) : undefined} />
      )}
    </View>
  );
}

function lyricsNote(kind: string, t: (k: string) => string): string | undefined {
  if (kind === "loading") return t("idle.lyricsLoading");
  if (kind === "instrumental") return t("idle.instrumental");
  if (kind === "none" || kind === "ready") return t("idle.noLyrics");
  if (kind === "error") return t("idle.lyricsError");
  return undefined;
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

function CoverLook({ state, cover, accent, wide, note }: { state: MusicState; cover: string | null; accent: string; wide: boolean; note?: string }) {
  const { width, height } = useWindowDimensions();
  const size = Math.round(wide ? Math.min(height * 0.62, width * 0.4) : Math.min(width * 0.78, height * 0.45));
  return (
    <View style={[s.center, wide && s.row]}>
      <View style={[s.cover, { width: size, height: size }]}>
        {cover ? (
          <Image source={{ uri: cover }} style={s.coverImage} accessibilityIgnoresInvertColors />
        ) : (
          <View style={[s.coverImage, s.coverEmpty]}>
            <Music size={size * 0.3} color={accent} />
          </View>
        )}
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

function LyricsLook({ state, lines, accent }: { state: MusicState; lines: { t: number; text: string }[]; accent: string }) {
  const { clockOffset } = useLink();
  const { width } = useWindowDimensions();
  useTick(200, state.playing);
  const at = indexAt(lines, currentPosition(state, Date.now(), clockOffset));
  const line = (i: number) => (i >= 0 && i < lines.length ? lines[i].text : "");
  const big = Math.round(Math.min(44, Math.max(28, width * 0.055)));
  return (
    <View style={s.lyrics}>
      <Text style={[s.lyricDim, { fontSize: big * 0.6, opacity: 0.35 }]} numberOfLines={2}>
        {line(at - 1)}
      </Text>
      <Text style={[s.lyricNow, { fontSize: big, lineHeight: big * 1.2 }]} numberOfLines={3} accessibilityLiveRegion="polite">
        {line(at) || "♪"}
      </Text>
      <Text style={[s.lyricDim, { fontSize: big * 0.6, opacity: 0.55 }]} numberOfLines={2}>
        {line(at + 1)}
      </Text>
      <Text style={[s.lyricDim, { fontSize: big * 0.6, opacity: 0.3 }]} numberOfLines={2}>
        {line(at + 2)}
      </Text>
      <View style={s.lyricsFoot}>
        <Text style={s.footText} numberOfLines={1}>
          {state.title}
          {state.artist ? <Text style={{ color: accent }}> · {state.artist}</Text> : null}
        </Text>
        <Progress state={state} accent={accent} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 28, padding: 32 },
  row: { flexDirection: "row", gap: 56 },
  empty: { color: island.fg2, fontSize: 20, fontWeight: "500" },
  cover: { borderRadius: 20, backgroundColor: "#000", shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 30, shadowOffset: { width: 0, height: 12 }, elevation: 16 },
  coverImage: { width: "100%", height: "100%", borderRadius: 20 },
  coverEmpty: { alignItems: "center", justifyContent: "center", backgroundColor: "#111" },
  meta: { gap: 6 },
  metaWide: { flex: 1, maxWidth: 480 },
  title: { color: island.fg, fontSize: 28, fontWeight: "700" },
  artist: { fontSize: 20, fontWeight: "500" },
  note: { color: island.fg2, fontSize: 15, marginTop: 8 },
  track: { height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.18)", overflow: "hidden", marginTop: 16 },
  trackFill: { height: "100%" },
  lyrics: { flex: 1, justifyContent: "center", gap: 18, paddingHorizontal: 48, paddingVertical: 32 },
  lyricNow: { color: island.fg, fontWeight: "700" },
  lyricDim: { color: island.fg, fontWeight: "600" },
  lyricsFoot: { position: "absolute", left: 48, right: 48, bottom: 36, gap: 0 },
  footText: { color: island.fg2, fontSize: 15, fontWeight: "500" },
});
