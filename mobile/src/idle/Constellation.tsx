/**
 * The Network and Reactive looks on screen: a Skia canvas fed one picture a
 * frame by `constellationRenderer.ts`, while the song plays or something is
 * still fading, and only while the page is on screen.
 */
import type { Timeline } from "@duri/idle";
import { currentPosition } from "@duri/protocol";
import { Canvas, createPicture, matchFont, PaintStyle, Picture, Skia, StrokeCap, StrokeJoin, TileMode, type SkPicture } from "@shopify/react-native-skia";
import { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { useLink } from "@/link/LinkProvider";
import { getTopic, useTopic } from "@/link/topics";
import { fontSizeFor, makeRenderer, type SkiaKit } from "./constellationRenderer";

const kit: SkiaKit = { Skia, PaintStyle, StrokeCap, StrokeJoin, TileMode };

export function Constellation({
  timeline,
  accent,
  reduceMotion,
  active,
  size = 1,
  backdrop = false,
}: {
  /** Null: only the circle. */
  timeline: Timeline | null;
  accent: string;
  reduceMotion: boolean;
  /** False while the page is off screen: no frames. */
  active: boolean;
  size?: number;
  backdrop?: boolean;
}) {
  const { clockOffset } = useLink();
  const music = useTopic("music.state");
  const [picture, setPicture] = useState<SkPicture | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const props = useRef({ accent, reduceMotion, size, backdrop, clockOffset, active });
  props.current = { accent, reduceMotion, size, backdrop, clockOffset, active };
  const kick = useRef<() => void>(() => {});

  // A new state (play, pause, seek, track) wakes the loop.
  useEffect(() => kick.current(), [music, accent, reduceMotion, size, backdrop, active]);

  useEffect(() => {
    const { w: width, h: height } = box;
    if (!width || !height) return;
    const fontSize = fontSizeFor(width);
    const font = matchFont({ fontFamily: Platform.select({ ios: "Helvetica Neue", default: "sans-serif" }), fontSize, fontWeight: "600" });
    const draw = makeRenderer(kit, width, height, timeline, font, fontSize);
    let raf = 0;
    let lastFrame = 0;
    let wakeUntil = 0;
    let stopped = false;

    const frame = () => {
      raf = 0;
      if (stopped) return;
      const now = Date.now();
      const dt = lastFrame ? Math.min(100, now - lastFrame) : 16;
      lastFrame = now;
      const p = props.current;
      const state = getTopic("music.state");
      let moving = false;
      const pic = createPicture(
        (c) => {
          moving = draw(c, {
            now,
            dt,
            pos: state ? currentPosition(state, now, p.clockOffset) : 0,
            playing: !!state?.playing,
            level: getTopic("audio.level") ?? 0,
            accent: p.accent,
            reduce: p.reduceMotion,
            size: p.size,
            backdrop: p.backdrop,
          });
        },
        { width, height },
      );
      setPicture(pic);
      if (p.active && (moving || now < wakeUntil)) raf = requestAnimationFrame(frame);
      else lastFrame = 0;
    };

    kick.current = () => {
      wakeUntil = Date.now() + 600;
      if (!raf && props.current.active) raf = requestAnimationFrame(frame);
    };
    kick.current();
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      kick.current = () => {};
    };
  }, [timeline, box]);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - box.w) > 1 || Math.abs(height - box.h) > 1) setBox({ w: width, h: height });
  };

  return (
    <View style={StyleSheet.absoluteFill} onLayout={onLayout} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {picture && (
        <Canvas style={StyleSheet.absoluteFill}>
          <Picture picture={picture} />
        </Canvas>
      )}
    </View>
  );
}
