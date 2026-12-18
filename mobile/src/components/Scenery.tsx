/**
 * What lies behind the Deck and Idle in a moving theme or with the person's
 * own photo. The lights are pictures drawn once and moved by the native
 * driver, so nothing runs in JavaScript while they drift. Plain themes have
 * none of it.
 */
import { memo, useEffect, useMemo, useRef } from "react";
import { Animated, Easing, Image, StyleSheet, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { photoUri, useAppearance, type Place } from "@/appearance";
import { useReduceMotion } from "@/idle/MusicPage";
import { PHOTO_DIM, THEME_DEFS, type Glow, type Scene, type ThemeId } from "@/themes";

/** The same "random" numbers every time, so a star keeps its place. */
function scatter(seed: number) {
  let v = seed;
  return () => {
    v = (v * 16807) % 2147483647;
    return v / 2147483647;
  };
}

function Detail({ kind, w, h }: { kind: Scene["detail"]; w: number; h: number }) {
  const next = scatter(7919);
  // As many on a tablet as there is room for.
  const many = (per: number) => Math.min(260, Math.max(24, Math.round((w * h) / per)));
  switch (kind) {
    case "stars":
      return Array.from({ length: many(3600) }, (_, i) => <Circle key={i} cx={next() * w} cy={next() * h} r={0.5 + next() ** 4 * 1.5} fill="#ffffff" opacity={0.25 + next() * 0.6} />);
    case "bubbles":
      return Array.from({ length: many(13000) }, (_, i) => {
        const r = 2 + next() ** 3 * 16;
        const [cx, cy] = [next() * w, next() * h];
        return <Circle key={i} cx={cx} cy={cy} r={r} fill="#ffffff" fillOpacity={0.035} stroke="#ffffff" strokeOpacity={0.16} strokeWidth={1} />;
      });
    case "spikes": {
      // A durian's rind: rows of little pyramids, lit from the left.
      const [a, b] = [38, 33];
      const left: string[] = [];
      const right: string[] = [];
      for (let row = 0; row * b < h + b; row++) {
        for (let col = -1; col * a < w + a; col++) {
          const x = col * a + (row % 2 ? a / 2 : 0);
          const y = row * b;
          left.push(`M${x} ${y + b * 0.62}L${x + a / 2} ${y}V${y + b}Z`);
          right.push(`M${x + a} ${y + b * 0.62}L${x + a / 2} ${y}V${y + b}Z`);
        }
      }
      return (
        <>
          <Path d={left.join("")} fill="#f3e58a" opacity={0.1} />
          <Path d={right.join("")} fill="#000000" opacity={0.16} />
        </>
      );
    }
    case "sun":
      return <Circle cx={w / 2} cy={h * 0.56} r={Math.min(w, h) * 0.24} fill="url(#sun)" />;
  }
}

/** Details that drift: how far in one round, in screens, and how long it takes. Two copies follow each other, so there is no seam. */
const DRIFT: Partial<Record<Scene["detail"], { x: number; y: number; ms: number }>> = {
  stars: { x: -1, y: 0, ms: 70_000 },
  bubbles: { x: 0, y: -1, ms: 32_000 },
};

/** Stars pass by slowly; bubbles rise. */
const Drifting = memo(function Drifting({ kind, w, h, still }: { kind: Scene["detail"]; w: number; h: number; still: boolean }) {
  const at = useRef(new Animated.Value(0)).current;
  const { x, y, ms } = DRIFT[kind]!;
  useEffect(() => {
    if (still) return;
    at.setValue(0);
    const loop = Animated.loop(Animated.timing(at, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [at, ms, still]);
  const by = (n: number) => at.interpolate({ inputRange: [0, 1], outputRange: [0, n] });
  return (
    <Animated.View style={{ position: "absolute", left: 0, top: 0, width: w, height: h, transform: [{ translateX: by(x * w) }, { translateY: by(y * h) }] }}>
      {[0, 1].map((i) => (
        <Svg key={i} width={w} height={h} style={{ position: "absolute", left: -x * w * i, top: -y * h * i }}>
          <Detail kind={kind} w={w} h={h} />
        </Svg>
      ))}
    </Animated.View>
  );
});

/** The sky, and the details that stay put. */
const Sky = memo(function Sky({ scene, w, h, plain }: { scene: Scene; w: number; h: number; plain?: boolean }) {
  const last = scene.sky.length - 1;
  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          {scene.sky.map((color, i) => (
            <Stop key={i} offset={i / last} stopColor={color} />
          ))}
        </LinearGradient>
        <LinearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
          <Stop offset={0} stopColor="#ffdc8a" stopOpacity={0.95} />
          <Stop offset={1} stopColor="#ff7a59" stopOpacity={0.25} />
        </LinearGradient>
      </Defs>
      <Rect width={w} height={h} fill="url(#sky)" />
      {!plain && !DRIFT[scene.detail] && <Detail kind={scene.detail} w={w} h={h} />}
    </Svg>
  );
});

/** Swings between -1 and 1 for ever, `pace` ms from the middle to an end. */
function useSwing(pace: number, still: boolean) {
  const at = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (still) return;
    const swing = (toValue: number, duration: number, easing: (v: number) => number) => Animated.timing(at, { toValue, duration, easing, useNativeDriver: true });
    const both = Easing.inOut(Easing.sin);
    const loop = Animated.loop(Animated.sequence([swing(1, pace, Easing.out(Easing.sin)), swing(-1, pace * 2, both), swing(0, pace, Easing.in(Easing.sin))]));
    loop.start();
    return () => loop.stop();
  }, [at, pace, still]);
  return at;
}

/** One light, at its place. Each swings out and back at its own pace, the other way from the one before. */
const Light = memo(function Light({ glow, w, h, pace, way, still }: { glow: Glow; w: number; h: number; pace: number; way: 1 | -1; still: boolean }) {
  const at = useSwing(pace, still);
  const width = 2 * glow.rx * w;
  const height = 2 * glow.ry * h;
  const by = (n: number) => at.interpolate({ inputRange: [-1, 1], outputRange: [-n, n] });
  return (
    <Animated.View
      style={{
        position: "absolute",
        left: glow.x * w - width / 2,
        top: glow.y * h - height / 2,
        width,
        height,
        transform: [
          { translateX: by(w * 0.32 * way) },
          { translateY: by(h * -0.07) },
          { rotate: `${glow.turn ?? 0}deg` },
          { scale: at.interpolate({ inputRange: [-1, 1], outputRange: [0.8, 1.2] }) },
        ],
      }}
    >
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id="glow" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset={0} stopColor={glow.color} stopOpacity={glow.opacity} />
            <Stop offset={0.45} stopColor={glow.color} stopOpacity={glow.opacity * 0.45} />
            <Stop offset={1} stopColor={glow.color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={width / 2} cy={height / 2} rx={width / 2} ry={height / 2} fill="url(#glow)" />
      </Svg>
    </Animated.View>
  );
});

/** A scene at any size: full screen, or small in Settings. */
export function ScenePicture({ scene, w, h, still = true, plain }: { scene: Scene; w: number; h: number; still?: boolean; plain?: boolean }) {
  return (
    <>
      <Sky scene={scene} w={w} h={h} plain={plain} />
      {scene.glows.map((glow, i) => (
        <Light key={i} glow={glow} w={w} h={h} pace={3600 + i * 1100} way={i % 2 ? -1 : 1} still={still} />
      ))}
      {!plain && DRIFT[scene.detail] && <Drifting kind={scene.detail} w={w} h={h} still={still} />}
    </>
  );
}

/** What Idle keeps of a scene: it is lit for hours, often at night. */
const IDLE_DIM = 0.55;

/** `still`: not moving, as while another screen covers it. Idle never moves. `dim`: text lies right on it. */
export function Scenery({ place, still, dim }: { place: Place; still?: boolean; dim?: boolean }) {
  const appearance = useAppearance();
  const { width: w, height: h } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const idle = place === "idle";
  const theme: ThemeId = idle && appearance.idle !== "same" ? appearance.idle : appearance.app;
  const scene = THEME_DEFS[theme].scene;
  const uri = useMemo(() => photoUri(appearance, place), [appearance, place]);
  if (!scene && !uri) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.clip]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {scene ? <ScenePicture scene={scene} w={w} h={h} still={still || idle || reduceMotion} /> : <Image source={{ uri: uri! }} style={StyleSheet.absoluteFill} resizeMode="cover" resizeMethod="resize" />}
      {(idle || dim || uri) && <View style={[StyleSheet.absoluteFill, { backgroundColor: "#000000", opacity: uri ? PHOTO_DIM : IDLE_DIM }]} />}
    </View>
  );
}

const s = StyleSheet.create({ clip: { overflow: "hidden" } });
