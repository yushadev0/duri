/**
 * The Lyrics look, as on the PC: the line being sung is bright and sits a
 * little above the middle; the list glides to it, lines grow and fade as
 * they come and go. With word timing, the words light up as they're sung.
 * Plain (untimed) lyrics are a page to scroll. Reduce Motion: no gliding,
 * no scaling, the same states by opacity alone.
 *
 * Animations run on the native driver: smooth even while JS is busy.
 */
import type { LyricLine, LyricWord, Timeline } from "@duri/idle";
import { indexAt } from "@duri/idle";
import { currentPosition, type MusicState } from "@duri/protocol";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Easing, Image, ScrollView, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { useLink } from "@/link/LinkProvider";
import { island } from "@/theme";

const GLIDE_MS = 650;
const LINE_MS = 420;
/** Where the current line's middle sits, as a share of the viewport's height. */
const ANCHOR = 0.42;
const EASE = Easing.bezier(0.22, 1, 0.36, 1);

type When = "past" | "now" | "next";

/** Song position, re-rendering every `ms` while playing. */
function usePosition(state: MusicState, ms: number) {
  const { clockOffset } = useLink();
  const [, set] = useState(0);
  useEffect(() => {
    if (!state.playing) return;
    const timer = setInterval(() => set((n) => n + 1), ms);
    return () => clearInterval(timer);
  }, [ms, state.playing]);
  return currentPosition(state, Date.now(), clockOffset);
}

export function LyricsLook({
  state,
  timeline,
  cover,
  accent,
  reduceMotion,
}: {
  state: MusicState;
  timeline: Timeline;
  cover: string | null;
  accent: string;
  reduceMotion: boolean;
}) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const wide = width > height && width >= 700;
  const fontSize = Math.round(Math.min(40, Math.max(26, (wide ? width * 0.55 : width) * 0.068)));

  const side = wide && (
    <View style={s.side}>
      {cover && <Image source={{ uri: cover }} style={[s.sideCover, { width: Math.min(height * 0.36, 320), height: Math.min(height * 0.36, 320) }]} />}
      <Text style={s.sideTitle} numberOfLines={2}>
        {state.title}
      </Text>
      {!!state.artist && <Text style={[s.sideArtist, { color: accent }]}>{state.artist}</Text>}
      {!timeline.synced && <Text style={s.note}>{t("idle.unsynced")}</Text>}
    </View>
  );

  return (
    <View style={[s.fill, wide && s.row]}>
      {side}
      {timeline.synced ? (
        <Synced state={state} timeline={timeline} fontSize={fontSize} accent={accent} reduceMotion={reduceMotion} />
      ) : (
        <ScrollView contentContainerStyle={s.plain}>
          {timeline.lines.map((line, i) => (
            <Text key={i} style={[s.line, { fontSize: fontSize * 0.75, lineHeight: fontSize * 0.75 * 1.3, opacity: 0.8 }]}>
              {line.text || " "}
            </Text>
          ))}
        </ScrollView>
      )}
      {!wide && (
        <View style={s.foot} pointerEvents="none">
          <Text style={s.footText} numberOfLines={1}>
            {state.title}
            {state.artist ? <Text style={{ color: accent }}> · {state.artist}</Text> : null}
          </Text>
        </View>
      )}
    </View>
  );
}

function Synced({ state, timeline, fontSize, accent, reduceMotion }: { state: MusicState; timeline: Timeline; fontSize: number; accent: string; reduceMotion: boolean }) {
  // Word timing needs a finer tick than whole lines.
  const pos = usePosition(state, timeline.wordTimed ? 80 : 200);
  const idx = indexAt(timeline.lines, pos);
  const [viewport, setViewport] = useState(0);
  const tops = useRef<{ y: number; h: number }[]>([]);
  const [measured, setMeasured] = useState(0);
  const translate = useRef(new Animated.Value(0)).current;
  const first = useRef(true);
  const current = useRef(idx);
  current.current = idx;
  // Stable, so lines that didn't change skip rendering (Line is memoized).
  const onLine = useCallback((i: number, y: number, h: number) => {
    tops.current[i] = { y, h };
    // Re-anchor once the line we're on has a place.
    if (i === Math.max(0, current.current)) setMeasured((n) => n + 1);
  }, []);

  useEffect(() => {
    const at = tops.current[Math.max(0, idx)];
    if (!at || !viewport) return;
    const y = viewport * ANCHOR - (at.y + at.h / 2);
    // The first placement (and every one under Reduce Motion) jumps.
    if (first.current || reduceMotion) {
      first.current = false;
      translate.setValue(y);
      return;
    }
    Animated.timing(translate, { toValue: y, duration: GLIDE_MS, easing: EASE, useNativeDriver: true }).start();
  }, [idx, viewport, measured, reduceMotion, translate]);

  useEffect(() => {
    first.current = true;
    tops.current = [];
  }, [timeline]);

  return (
    <View style={s.viewport} onLayout={(e: LayoutChangeEvent) => setViewport(e.nativeEvent.layout.height)}>
      <Animated.View style={[s.list, { transform: [{ translateY: translate }] }]}>
        {timeline.lines.map((line, i) => (
          <Line
            key={i}
            index={i}
            line={line}
            words={i === idx && timeline.wordTimed ? wordsOf(timeline, i) : null}
            pos={i === idx ? pos : 0}
            when={i === idx ? "now" : i < idx ? "past" : "next"}
            fontSize={fontSize}
            accent={accent}
            reduceMotion={reduceMotion}
            onLayout={onLine}
          />
        ))}
      </Animated.View>
    </View>
  );
}

function wordsOf(timeline: Timeline, li: number): LyricWord[] {
  const out: LyricWord[] = [];
  for (let k = timeline.lines[li].firstWord; k < timeline.words.length && timeline.words[k].line === li; k++) out.push(timeline.words[k]);
  return out;
}

const STYLE: Record<When, { opacity: number; scale: number }> = {
  past: { opacity: 0.28, scale: 0.94 },
  now: { opacity: 1, scale: 1 },
  next: { opacity: 0.5, scale: 0.94 },
};

const Line = memo(function Line({
  index,
  line,
  words,
  pos,
  when,
  fontSize,
  accent,
  reduceMotion,
  onLayout,
}: {
  index: number;
  line: LyricLine;
  /** The current line's words, when the song has word timing. */
  words: LyricWord[] | null;
  pos: number;
  when: When;
  fontSize: number;
  accent: string;
  reduceMotion: boolean;
  onLayout(index: number, y: number, h: number): void;
}) {
  const opacity = useRef(new Animated.Value(STYLE[when].opacity)).current;
  const scale = useRef(new Animated.Value(reduceMotion ? 1 : STYLE[when].scale)).current;
  useEffect(() => {
    const target = STYLE[when];
    Animated.parallel([
      Animated.timing(opacity, { toValue: target.opacity, duration: LINE_MS, easing: EASE, useNativeDriver: true }),
      Animated.timing(scale, { toValue: reduceMotion ? 1 : target.scale, duration: LINE_MS, easing: EASE, useNativeDriver: true }),
    ]).start();
  }, [when, reduceMotion, opacity, scale]);

  const text = line.text || "♪";
  const style = [s.line, { fontSize, lineHeight: fontSize * 1.22 }];
  return (
    <Animated.View
      onLayout={(e: LayoutChangeEvent) => onLayout(index, e.nativeEvent.layout.y, e.nativeEvent.layout.height)}
      style={{ opacity, transform: [{ scale }], transformOrigin: "left center" }}
    >
      {words && words.length ? (
        <Text style={style} accessibilityLabel={text}>
          {words.map((w, j) => {
            const sung = w.t <= pos;
            const singing = sung && pos < w.end;
            return (
              <Text key={j} style={{ color: singing ? accent : island.fg, opacity: sung ? 1 : 0.42 }}>
                {w.text}
                {w.last ? "" : " "}
              </Text>
            );
          })}
        </Text>
      ) : (
        <Text style={style}>{text}</Text>
      )}
    </Animated.View>
  );
});

const s = StyleSheet.create({
  fill: { flex: 1 },
  row: { flexDirection: "row" },
  side: { width: "38%", justifyContent: "center", paddingLeft: 56, paddingRight: 24, gap: 8 },
  sideCover: { borderRadius: 18, marginBottom: 18 },
  sideTitle: { color: island.fg, fontSize: 24, fontWeight: "700" },
  sideArtist: { fontSize: 18, fontWeight: "500" },
  note: { color: island.fg2, fontSize: 15, marginTop: 8 },
  viewport: { flex: 1, overflow: "hidden" },
  list: { paddingHorizontal: 40, gap: 18 },
  line: { color: island.fg, fontWeight: "700" },
  plain: { paddingHorizontal: 40, paddingVertical: 80, gap: 14 },
  foot: { position: "absolute", left: 40, right: 40, bottom: 36 },
  footText: { color: island.fg2, fontSize: 15, fontWeight: "500" },
});
