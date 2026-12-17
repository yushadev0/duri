/**
 * Idle's Music page going dim when it has shown the same picture for long:
 * the drift moves it only a little, so a bright cover would light the same
 * OLED pixels for hours. Paused, all of it dims; while a song plays, what
 * stays put does (the cover, the names, the blurred backdrop), not the lyrics.
 * A touch, another cover, or the music starting or stopping brings it back.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated } from "react-native";

const PAUSED_MS = 2 * 60_000;
const PLAYING_MS = 15 * 60_000;
const DIM = 0.35;
const DIM_MS = 4000;
const WAKE_MS = 300;

/** `awake`: the controls are on screen, so it stays bright. */
export function useRest({ cover, playing, active, awake }: { cover: string | null; playing: boolean; active: boolean; awake: boolean }) {
  // Between two songs there is no cover for a moment; an album keeps its cover, and its time.
  const last = useRef(cover);
  if (cover) last.current = cover;
  const picture = last.current;

  const [resting, setResting] = useState(false);
  const [touches, setTouches] = useState(0);
  const touch = useCallback(() => setTouches((n) => n + 1), []);
  useEffect(() => {
    setResting(false);
    if (!active || awake) return;
    const timer = setTimeout(() => setResting(true), playing ? PLAYING_MS : PAUSED_MS);
    return () => clearTimeout(timer);
  }, [picture, playing, active, awake, touches]);

  return { all: useDim(resting && !playing), still: useDim(resting && playing), touch };
}

function useDim(on: boolean) {
  const opacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    Animated.timing(opacity, { toValue: on ? DIM : 1, duration: on ? DIM_MS : WAKE_MS, useNativeDriver: true }).start();
  }, [on, opacity]);
  return opacity;
}
