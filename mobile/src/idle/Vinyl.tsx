/**
 * The Cover look's little secret, as on the PC (src/apps/music/idle/
 * IdleViews.tsx, FlipCover): tap the cover and it flips over into a vinyl
 * record, the cover as its label, spinning while the song plays. A tonearm
 * lowers onto it, creeps toward the label as the song goes on, and lifts
 * off when it stops. Tap again to flip back. Reduce Motion: the sides
 * cross-fade, nothing spins or swings.
 *
 * Everything moves on the native driver.
 */
import { Music } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Animated, Easing, Image, Pressable, StyleSheet, View } from "react-native";
import Svg, { Circle, G, Line, Path, Rect } from "react-native-svg";
import { currentPosition, type MusicState } from "@duri/protocol";
import { useLink } from "@/link/LinkProvider";

/** About 22 rpm: slower than a real 33⅓, which felt hurried on screen. */
const TURN_MS = 2770;
const FLIP_MS = 820;
/** A little overshoot, so it lands with a flip-flop. */
const FLIP_EASE = Easing.bezier(0.34, 1.36, 0.5, 1);
/** Tonearm angles (deg, clockwise from straight down): off the record, outer groove, last groove. */
const ARM_REST = -8;
const ARM_START = 5;
const ARM_END = 28.5;
/** The arm waits for the flip to land before it swings in. */
const ARM_DELAY_MS = 650;
const ARM_MS = 1100;
const ARM_EASE = Easing.bezier(0.45, 0, 0.2, 1);

export function FlipCover({
  size,
  cover,
  accent,
  state,
  reduceMotion,
  onFlip,
}: {
  size: number;
  cover: string | null;
  accent: string;
  state: MusicState;
  reduceMotion: boolean;
  /** Told when it turns into a record (true) or back into the cover. */
  onFlip?(vinyl: boolean): void;
}) {
  const { t } = useTranslation();
  const [vinyl, setVinyl] = useState(false);
  const flip = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.timing(flip, {
      toValue: vinyl ? 1 : 0,
      duration: reduceMotion ? 200 : FLIP_MS,
      easing: reduceMotion ? Easing.linear : FLIP_EASE,
      useNativeDriver: true,
    }).start();
  }, [vinyl, reduceMotion, flip]);

  const squeeze = (to: number) => Animated.timing(press, { toValue: to, duration: 140, useNativeDriver: true }).start();

  // Reduce Motion: a cross-fade; otherwise the sides turn on Y, each hiding its back.
  const front = reduceMotion
    ? { opacity: flip.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }
    : {
        // Hidden past the edge too: on iOS backfaceVisibility hides a view's own layer, not its children's.
        opacity: flip.interpolate({ inputRange: [0, 0.5, 0.5001, 1], outputRange: [1, 1, 0, 0] }),
        transform: [{ perspective: 1600 }, { rotateY: flip.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "180deg"] }) }],
      };
  const back = reduceMotion
    ? { opacity: flip }
    : {
        opacity: flip.interpolate({ inputRange: [0, 0.5, 0.5001, 1], outputRange: [0, 0, 1, 1] }),
        transform: [{ perspective: 1600 }, { rotateY: flip.interpolate({ inputRange: [0, 1], outputRange: ["180deg", "360deg"] }) }],
      };

  return (
    <Pressable
      onPress={() => {
        setVinyl(!vinyl);
        onFlip?.(!vinyl);
      }}
      onPressIn={() => squeeze(0.97)}
      onPressOut={() => squeeze(1)}
      accessibilityRole="button"
      accessibilityState={{ selected: vinyl }}
      accessibilityLabel={vinyl ? t("idle.showCover") : t("idle.showRecord")}
      style={{ width: size, height: size }}
    >
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale: press }] }]}>
        <Animated.View style={[StyleSheet.absoluteFill, s.face, front]}>
          <View style={[s.cover, { borderRadius: size * 0.055 }]}>
            {cover ? (
              <Image source={{ uri: cover }} style={s.fill} />
            ) : (
              <View style={[s.fill, s.empty]}>
                <Music size={size * 0.3} color={accent} />
              </View>
            )}
          </View>
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, s.face, back]} pointerEvents="none">
          <Record size={size} cover={cover} accent={accent} spinning={vinyl && state.playing && !reduceMotion} />
          <Sheen size={size} />
          <Tonearm on={vinyl} state={state} reduceMotion={reduceMotion} />
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

function Record({ size, cover, accent, spinning }: { size: number; cover: string | null; accent: string; spinning: boolean }) {
  const spin = useRef(new Animated.Value(0)).current;

  // Turns from wherever it stopped, one revolution at a time.
  useEffect(() => {
    if (!spinning) return;
    let cancelled = false;
    const run = () =>
      spin.stopAnimation((v) => {
        if (cancelled) return;
        const target = Math.floor(v) + 1;
        Animated.timing(spin, { toValue: target, duration: (target - v) * TURN_MS, easing: Easing.linear, useNativeDriver: true }).start(
          ({ finished }) => finished && !cancelled && run(),
        );
      });
    run();
    return () => {
      cancelled = true;
      spin.stopAnimation();
    };
  }, [spinning, spin]);

  const r = 50;
  const label = size * 0.34;
  return (
    <View style={[s.record, { borderRadius: size / 2 }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }]}>
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Circle cx={r} cy={r} r={r} fill="#0b0b0c" />
          {/* Fine grooves, then the gaps between tracks and a bright ring by the label. */}
          {Array.from({ length: 44 }, (_, i) => (
            <Circle key={i} cx={r} cy={r} r={18 + i * 0.72} fill="none" stroke={i % 2 ? "#1a1a1d" : "#111113"} strokeWidth={0.36} />
          ))}
          <Circle cx={r} cy={r} r={16.8} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth={0.4} />
          <Circle cx={r} cy={r} r={23.9} fill="none" stroke="rgba(0,0,0,0.6)" strokeWidth={0.5} />
          <Circle cx={r} cy={r} r={32.5} fill="none" stroke="rgba(0,0,0,0.6)" strokeWidth={0.5} />
          <Circle cx={r} cy={r} r={49.5} fill="none" stroke="rgba(255,255,255,0.05)" strokeWidth={1} />
        </Svg>
        <View style={[s.label, { width: label, height: label, borderRadius: label / 2, marginLeft: -label / 2, marginTop: -label / 2 }]}>
          {cover ? (
            <Image source={{ uri: cover }} style={s.fill} />
          ) : (
            <View style={[s.fill, s.empty, { backgroundColor: accent }]}>
              <Music size={label * 0.45} color="rgba(255,255,255,0.85)" />
            </View>
          )}
        </View>
        <View style={[s.spindle, { width: size * 0.024, height: size * 0.024, borderRadius: size * 0.012, marginLeft: -size * 0.012, marginTop: -size * 0.012 }]} />
      </Animated.View>
    </View>
  );
}

/** The light on the vinyl stays put while the record turns under it. */
function Sheen({ size }: { size: number }) {
  // Two soft wedges (an annulus sector each), outside the label.
  const wedge = (from: number, to: number) => {
    const a = (d: number) => ((d - 90) * Math.PI) / 180;
    const [r0, r1] = [18, 50];
    const p = (r: number, d: number) => `${50 + r * Math.cos(a(d))} ${50 + r * Math.sin(a(d))}`;
    return `M ${p(r0, from)} L ${p(r1, from)} A ${r1} ${r1} 0 0 1 ${p(r1, to)} L ${p(r0, to)} A ${r0} ${r0} 0 0 0 ${p(r0, from)} Z`;
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
      <Path d={wedge(40, 80)} fill="rgba(255,255,255,0.07)" />
      <Path d={wedge(215, 250)} fill="rgba(255,255,255,0.05)" />
    </Svg>
  );
}

/**
 * The tonearm, in the record's 0–100 box with its pivot off the top right.
 * Rotated as a whole view around that pivot (transformOrigin), so it runs
 * on the native driver.
 */
function Tonearm({ on, state, reduceMotion }: { on: boolean; state: MusicState; reduceMotion: boolean }) {
  const { clockOffset } = useLink();
  const playing = on && state.playing;
  const [landed, setLanded] = useState(false);
  const [, setTick] = useState(0);
  const angle = useRef(new Animated.Value(ARM_REST)).current;

  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => setLanded(true), ARM_DELAY_MS);
    const tick = setInterval(() => setTick((n) => n + 1), 1000);
    return () => {
      clearTimeout(id);
      clearInterval(tick);
      setLanded(false);
    };
  }, [playing]);

  const down = playing && landed;
  const progress = state.durationMs > 0 ? Math.min(1, currentPosition(state, Date.now(), clockOffset) / state.durationMs) : 0;
  const target = down ? ARM_START + (ARM_END - ARM_START) * progress : ARM_REST;

  useEffect(() => {
    Animated.timing(angle, { toValue: target, duration: reduceMotion ? 0 : ARM_MS, easing: ARM_EASE, useNativeDriver: true }).start();
  }, [target, reduceMotion, angle]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        down ? s.armShadowDown : s.armShadowUp,
        { transformOrigin: "95% 5%", transform: [{ rotate: angle.interpolate({ inputRange: [-360, 360], outputRange: ["-360deg", "360deg"] }) }] },
      ]}
    >
      <Svg width="100%" height="100%" viewBox="0 0 100 100" style={{ overflow: "visible" }}>
        <G>
          <Rect x={92.4} y={-8} width={5.2} height={7.5} rx={1.2} fill="#55555b" />
          <Line x1={95} y1={5} x2={95} y2={66} stroke="#cfcfd4" strokeWidth={1.1} strokeLinecap="round" />
          <Rect x={93} y={65} width={4.6} height={9.5} rx={0.9} fill="#dcdce0" transform="rotate(14 95 66)" />
          <Circle cx={95} cy={5} r={5.2} fill="#232327" stroke="rgba(255,255,255,0.14)" strokeWidth={0.6} />
          <Circle cx={95} cy={5} r={2.4} fill="#8e8e94" />
        </G>
      </Svg>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  fill: { width: "100%", height: "100%" },
  face: { backfaceVisibility: "hidden" },
  cover: { flex: 1, overflow: "hidden", backgroundColor: "#111" },
  empty: { alignItems: "center", justifyContent: "center" },
  record: {
    flex: 1,
    overflow: "hidden",
    backgroundColor: "#0b0b0c",
  },
  label: { position: "absolute", left: "50%", top: "50%", overflow: "hidden", borderWidth: 3, borderColor: "rgba(0,0,0,0.55)" },
  spindle: { position: "absolute", left: "50%", top: "50%", backgroundColor: "#050505", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)" },
  // Resting on the record, the arm sits lower: a tighter shadow.
  armShadowUp: { shadowColor: "#000", shadowOpacity: 0.55, shadowRadius: 8, shadowOffset: { width: 0, height: 10 } },
  armShadowDown: { shadowColor: "#000", shadowOpacity: 0.6, shadowRadius: 3, shadowOffset: { width: 0, height: 4 } },
});
