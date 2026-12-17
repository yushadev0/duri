/**
 * The Lyrics look, as on the PC: the line being sung is bright and sits a
 * little above the middle; the list glides to it, lines grow and fade as
 * they come and go. With word timing, the words light up as they're sung.
 * Plain (untimed) lyrics are a page to scroll. Reduce Motion: no gliding,
 * no scaling, the same states by opacity alone. Tapping a timed line plays
 * the song from there, as on the PC.
 *
 * Lines fade out toward the top and bottom edges instead of running to the
 * screen's edge: each line's opacity follows its place on screen, computed
 * on the native driver from the same value that moves the list.
 *
 * The cover (beside the lyrics, or small by the song's name on a phone) has
 * the Cover look's secret too: tap it and it turns into a record.
 *
 * Animations run on the native driver: smooth even while JS is busy.
 */
import type { LyricLine, LyricWord, Timeline } from "@duri/idle";
import { indexAt } from "@duri/idle";
import { currentPosition, type MusicState } from "@duri/protocol";
import * as Haptics from "expo-haptics";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Easing, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from "react-native";
import { useLink } from "@/link/LinkProvider";
import { island } from "@/theme";
import { FlipCover } from "./Vinyl";

const GLIDE_MS = 650;
const LINE_MS = 420;
/** Where the current line's middle sits, as a share of the viewport's height. */
const ANCHOR = 0.42;
const EASE = Easing.bezier(0.22, 1, 0.36, 1);
/** How much of the viewport, at the top and at the bottom, the lines fade across. */
const EDGE = 0.2;

/** What moves the lines on screen: a line's top on screen is `offset + its y`. */
type Offset = Animated.AnimatedMultiplication;

/** A line's opacity for where it is: 1 in the middle, 0 at the edges. */
function useEdgeFade(offset: Offset, viewport: number, box: { y: number; h: number } | null) {
  return useMemo(() => {
    if (!box || viewport <= 0) return null;
    const fade = viewport * EDGE;
    const mid = box.y + box.h / 2;
    return offset.interpolate({
      inputRange: [-mid, fade - mid, viewport - fade - mid, viewport - mid],
      outputRange: [0, 1, 1, 0],
      extrapolate: "clamp",
    });
  }, [offset, viewport, box]);
}

/**
 * Plays the song from a line. The lyrics go there at once, until the PC
 * reports the new position (or 2 seconds pass without one).
 */
function useSeek(state: MusicState) {
  const { call, clockOffset, status } = useLink();
  const [seek, setSeek] = useState<{ ms: number; at: number; from: number } | null>(null);
  useEffect(() => {
    if (!seek) return;
    if (state.positionUpdatedAt !== seek.from) return setSeek(null);
    const timer = setTimeout(() => setSeek(null), 2000);
    return () => clearTimeout(timer);
  }, [seek, state.positionUpdatedAt]);
  const latest = useRef({ call, clockOffset, from: state.positionUpdatedAt });
  latest.current = { call, clockOffset, from: state.positionUpdatedAt };
  const go = useCallback((ms: number) => {
    const { call, clockOffset, from } = latest.current;
    Haptics.selectionAsync().catch(() => {});
    setSeek({ ms, at: Date.now() + clockOffset, from });
    call("music.seek", { positionMs: Math.round(ms) }).catch(() => setSeek(null));
  }, []);
  return {
    state: seek ? { ...state, positionMs: seek.ms, positionUpdatedAt: seek.at } : state,
    go: state.canSeek && status.state === "connected" ? go : undefined,
  };
}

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
  dim,
}: {
  state: MusicState;
  timeline: Timeline;
  cover: string | null;
  accent: string;
  reduceMotion: boolean;
  /** Opacity of what stays put beside the lyrics (rest.ts). */
  dim: Animated.Value;
}) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  const wide = width > height && width >= 700;
  const fontSize = Math.round(Math.min(40, Math.max(26, (wide ? width * 0.55 : width) * 0.068)));

  const [vinyl, setVinyl] = useState(false);
  const coverSize = Math.round(Math.min(height * 0.36, 320));
  // Under the cover the song's name lines up with its left edge; under the record it centres on the spindle.
  const side = wide && (
    <Animated.View style={[s.side, { opacity: dim }]}>
      <View style={s.sideCover}>
        <FlipCover size={coverSize} cover={cover} accent={accent} state={state} reduceMotion={reduceMotion} onFlip={setVinyl} />
      </View>
      <View style={{ width: coverSize, gap: 8 }}>
        <Centring on={vinyl} width={coverSize} reduceMotion={reduceMotion}>
          <Text style={s.sideTitle} numberOfLines={2}>
            {state.title}
          </Text>
        </Centring>
        {!!state.artist && (
          <Centring on={vinyl} width={coverSize} reduceMotion={reduceMotion}>
            <Text style={[s.sideArtist, { color: accent }]} numberOfLines={2}>
              {state.artist}
            </Text>
          </Centring>
        )}
        {!timeline.synced && (
          <Centring on={vinyl} width={coverSize} reduceMotion={reduceMotion}>
            <Text style={s.note}>{t("idle.unsynced")}</Text>
          </Centring>
        )}
      </View>
    </Animated.View>
  );

  return (
    <View style={[s.fill, wide && s.row]}>
      {side}
      {timeline.synced ? (
        <Synced state={state} timeline={timeline} fontSize={fontSize} accent={accent} reduceMotion={reduceMotion} />
      ) : (
        <Plain timeline={timeline} fontSize={fontSize * 0.75} />
      )}
      {!wide && (
        <Animated.View style={[s.foot, { opacity: dim }]} pointerEvents="box-none">
          <FlipCover size={FOOT_COVER} cover={cover} accent={accent} state={state} reduceMotion={reduceMotion} />
          <View style={s.footMeta} pointerEvents="none">
            <Text style={s.footTitle} numberOfLines={1}>
              {state.title}
            </Text>
            {!!state.artist && (
              <Text style={[s.footArtist, { color: accent }]} numberOfLines={1}>
                {state.artist}
              </Text>
            )}
          </View>
        </Animated.View>
      )}
    </View>
  );
}

const FOOT_COVER = 56;
/** As long as the cover's flip, on the same curve without the overshoot. */
const CENTRE_MS = 820;

/**
 * Slides its child from the left edge of `width` to its middle. Text can't
 * animate its alignment, so the block is measured and moved instead.
 */
function Centring({ on, width, reduceMotion, children }: { on: boolean; width: number; reduceMotion: boolean; children: React.ReactNode }) {
  const [own, setOwn] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const target = on && own ? Math.max(0, (width - own) / 2) : 0;
  useEffect(() => {
    Animated.timing(x, { toValue: target, duration: reduceMotion ? 0 : CENTRE_MS, easing: EASE, useNativeDriver: true }).start();
  }, [target, reduceMotion, x]);
  return (
    <Animated.View
      style={{ alignSelf: "flex-start", maxWidth: width, transform: [{ translateX: x }] }}
      onLayout={(e: LayoutChangeEvent) => setOwn(e.nativeEvent.layout.width)}
    >
      {children}
    </Animated.View>
  );
}

/** Untimed lyrics: a page to scroll, fading at the edges like the synced list. */
function Plain({ timeline, fontSize }: { timeline: Timeline; fontSize: number }) {
  const [viewport, setViewport] = useState(0);
  const scroll = useRef(new Animated.Value(0)).current;
  const offset = useMemo(() => Animated.multiply(scroll, -1), [scroll]);
  return (
    <Animated.ScrollView
      style={s.viewport}
      contentContainerStyle={[s.plain, { paddingVertical: viewport * EDGE }]}
      onLayout={(e: LayoutChangeEvent) => setViewport(e.nativeEvent.layout.height)}
      onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scroll } } }], { useNativeDriver: true })}
      scrollEventThrottle={16}
      showsVerticalScrollIndicator={false}
    >
      {timeline.lines.map((line, i) => (
        <PlainLine key={i} text={line.text || " "} fontSize={fontSize} offset={offset} viewport={viewport} />
      ))}
    </Animated.ScrollView>
  );
}

function PlainLine({ text, fontSize, offset, viewport }: { text: string; fontSize: number; offset: Offset; viewport: number }) {
  const [box, setBox] = useState<{ y: number; h: number } | null>(null);
  const edge = useEdgeFade(offset, viewport, box);
  return (
    <Animated.Text
      onLayout={(e: LayoutChangeEvent) => setBox({ y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height })}
      style={[s.line, { fontSize, lineHeight: fontSize * 1.3, opacity: edge ? Animated.multiply(edge, 0.8) : 0.8 }]}
    >
      {text}
    </Animated.Text>
  );
}

function Synced({ state: reported, timeline, fontSize, accent, reduceMotion }: { state: MusicState; timeline: Timeline; fontSize: number; accent: string; reduceMotion: boolean }) {
  const { state, go } = useSeek(reported);
  // Word timing needs a finer tick than whole lines.
  const pos = usePosition(state, timeline.wordTimed ? 80 : 200);
  const idx = indexAt(timeline.lines, pos);
  const [viewport, setViewport] = useState(0);
  // Where each line is. Never cleared: onLayout only fires for a line whose
  // layout changed, so a cleared place might never be reported again and the
  // list would stop following the song.
  const tops = useRef<{ y: number; h: number }[]>([]);
  const [measured, setMeasured] = useState(0);
  const translate = useRef(new Animated.Value(0)).current;
  const offset = useMemo(() => Animated.multiply(translate, 1), [translate]);
  /** The lyrics the list was last placed for. */
  const placed = useRef<Timeline | null>(null);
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
    // The first placement of a song (and every one under Reduce Motion) jumps.
    const jump = placed.current !== timeline || reduceMotion;
    placed.current = timeline;
    if (jump) {
      translate.setValue(y);
      return;
    }
    Animated.timing(translate, { toValue: y, duration: GLIDE_MS, easing: EASE, useNativeDriver: true }).start();
  }, [idx, viewport, measured, timeline, reduceMotion, translate]);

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
            offset={offset}
            viewport={viewport}
            onLayout={onLine}
            onSeek={go}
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
  offset,
  viewport,
  onLayout,
  onSeek,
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
  offset: Offset;
  viewport: number;
  onLayout(index: number, y: number, h: number): void;
  /** Missing when the player can't seek. */
  onSeek?(ms: number): void;
}) {
  const touch = useRef({ x: 0, y: 0, at: 0 });
  const [box, setBox] = useState<{ y: number; h: number } | null>(null);
  const edge = useEdgeFade(offset, viewport, box);
  const opacity = useRef(new Animated.Value(STYLE[when].opacity)).current;
  const scale = useRef(new Animated.Value(reduceMotion ? 1 : STYLE[when].scale)).current;
  useEffect(() => {
    const target = STYLE[when];
    Animated.parallel([
      Animated.timing(opacity, { toValue: target.opacity, duration: LINE_MS, easing: EASE, useNativeDriver: true }),
      Animated.timing(scale, { toValue: reduceMotion ? 1 : target.scale, duration: LINE_MS, easing: EASE, useNativeDriver: true }),
    ]).start();
  }, [when, reduceMotion, opacity, scale]);
  const shown = useMemo(() => (edge ? Animated.multiply(opacity, edge) : opacity), [edge, opacity]);

  const text = line.text || "♪";
  const style = [s.line, { fontSize, lineHeight: fontSize * 1.22 }];
  return (
    <Animated.View
      onLayout={(e: LayoutChangeEvent) => {
        const { y, height: h } = e.nativeEvent.layout;
        setBox((b) => (b && b.y === y && b.h === h ? b : { y, h }));
        onLayout(index, y, h);
      }}
      // Not a Pressable: it measures where it is, and doesn't see the list's native animation.
      // As wide as its text, so a tap beside it still shows the controls.
      hitSlop={8}
      onStartShouldSetResponder={() => !!onSeek}
      onResponderTerminationRequest={() => true}
      onResponderGrant={(e) => {
        touch.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, at: Date.now() };
      }}
      onResponderRelease={(e) => {
        const { x, y, at } = touch.current;
        if (Math.hypot(e.nativeEvent.pageX - x, e.nativeEvent.pageY - y) < 12 && Date.now() - at < 600) onSeek?.(line.t);
      }}
      accessible
      accessibilityRole={onSeek ? "button" : "text"}
      accessibilityLabel={text}
      accessibilityActions={onSeek && [{ name: "activate" }]}
      onAccessibilityAction={() => onSeek?.(line.t)}
      style={{ alignSelf: "flex-start", opacity: shown, transform: [{ scale }], transformOrigin: "left center" }}
    >
      {words && words.length ? (
        <Text style={style}>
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
  sideCover: { marginBottom: 18, alignSelf: "flex-start" },
  sideTitle: { color: island.fg, fontSize: 24, fontWeight: "700" },
  sideArtist: { fontSize: 18, fontWeight: "500" },
  note: { color: island.fg2, fontSize: 15, marginTop: 8 },
  viewport: { flex: 1, overflow: "hidden" },
  list: { paddingHorizontal: 40, gap: 18 },
  line: { color: island.fg, fontWeight: "700" },
  plain: { paddingHorizontal: 40, gap: 14 },
  foot: { position: "absolute", left: 32, right: 32, bottom: 32, flexDirection: "row", alignItems: "center", gap: 14 },
  footMeta: { flex: 1 },
  footTitle: { color: island.fg, fontSize: 16, fontWeight: "600" },
  footArtist: { fontSize: 14, fontWeight: "500" },
});
