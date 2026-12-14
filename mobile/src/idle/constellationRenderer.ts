/**
 * The Network and Reactive looks' drawing, as on the PC (src/apps/music/idle/
 * IdleConstellation.tsx), for Skia instead of a 2D canvas. Same layout
 * (packages/idle), same timings, same envelope; only the drawing calls
 * differ (a glow is a drop shadow of the shape's own colour).
 *
 * No React and no React Native: the Skia object and its enums come in as
 * `kit`, so the same code draws in the app and, headless, in a check that
 * renders frames to PNG.
 */
import { follow, hash, indexAt, LABEL_GAP, placeLine, random, type Envelope, type Point, type Timeline } from "@duri/idle";
import type { PaintStyle, SkCanvas, SkFont, SkImageFilter, Skia, StrokeCap, StrokeJoin, TileMode } from "@shopify/react-native-skia";

/** The line to a word starts this long before the word, so the word lands on the beat. */
const LEAD_MS = 300;
const APPEAR_MS = 260;
const RIPPLE_MS = 1000;
const FADE_MS = 900;
const LINGER_MS = 2500;
const CIRCLE_EXIT_MS = 700;
const CIRCLE_FADE_MS = 450;
const HISTORY = 96;
const STARS = 110;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const easeOut = (t: number) => 1 - (1 - t) * (1 - t);

export interface SkiaKit {
  Skia: typeof Skia;
  PaintStyle: typeof PaintStyle;
  StrokeCap: typeof StrokeCap;
  StrokeJoin: typeof StrokeJoin;
  TileMode: typeof TileMode;
}

export interface FrameInput {
  now: number;
  /** Ms since the last frame (capped). */
  dt: number;
  /** Song position, ms. */
  pos: number;
  playing: boolean;
  /** The PC's output peak, 0–1. */
  level: number;
  accent: string;
  reduce: boolean;
  /** The circle's size, relative to Network's. */
  size: number;
  /** Let the background swell with the sound (Reactive). */
  backdrop: boolean;
}

interface Star {
  x: number;
  y: number;
  r: number;
  alpha: number;
  period: number;
  phase: number;
}

export const fontSizeFor = (width: number) => Math.round(clamp(width * 0.045, 20, 40));

export function makeRenderer(kit: SkiaKit, width: number, height: number, timeline: Timeline | null, font: SkFont, fontSize: number) {
  const WHITE = kit.Skia.Color("#ffffff");
  const CLEAR = kit.Skia.Color("rgba(0,0,0,0)");
  const lines = timeline?.lines ?? [];
  const words = timeline?.words ?? [];
  const layouts = new Map<number, Point[]>();
  const widths = new Map<number, number>();
  let env: Envelope = { peak: 0.04, value: 0 };
  const history = new Float32Array(HISTORY);
  let head = 0;
  let circleAlpha = 0;
  let spin = 0;
  const phase = [0, 1.3];
  let slow = 0;
  let swell = 0;

  const rnd = random(42);
  const stars: Star[] = Array.from({ length: STARS }, () => ({
    x: rnd() * width,
    y: rnd() * height,
    r: 0.5 + rnd() * 1.1,
    alpha: 0.08 + rnd() * 0.3,
    period: 500 + rnd() * 700,
    phase: rnd() * Math.PI * 2,
  }));

  // Two paints, reset for each shape; glows are cached by colour and size.
  const fill = kit.Skia.Paint();
  fill.setAntiAlias(true);
  const stroke = kit.Skia.Paint();
  stroke.setAntiAlias(true);
  stroke.setStyle(kit.PaintStyle.Stroke);
  const glows = new Map<string, SkImageFilter>();
  const glow = (color: string, blur: number) => {
    const key = `${color}|${blur}`;
    const cached = glows.get(key);
    if (cached) return cached;
    // Canvas shadowBlur is about twice the Gaussian sigma.
    const f = kit.Skia.ImageFilter.MakeDropShadow(0, 0, blur / 2, blur / 2, kit.Skia.Color(color), null);
    glows.set(key, f);
    return f;
  };
  const textWidth = (k: number) => {
    let w = widths.get(k);
    if (w === undefined) {
      w = font.measureText(words[k].text).width;
      widths.set(k, w);
    }
    return w;
  };

  const wordsOf = (li: number) => {
    const out: number[] = [];
    for (let k = lines[li].firstWord; k < words.length && words[k].line === li; k++) out.push(k);
    return out;
  };

  const layout = (li: number): Point[] => {
    let pts = layouts.get(li);
    if (!pts) {
      const sizes = wordsOf(li).map((k) => ({ w: textWidth(k), h: fontSize }));
      // Leave the top for Done and the bottom for the controls.
      const area = { x0: width * 0.07, x1: width * 0.93, y0: height * 0.14, y1: height * 0.76 };
      pts = placeLine(sizes, area, hash(`${li}\u0000${lines[li].text}`));
      layouts.set(li, pts);
    }
    return pts;
  };

  const lineAlpha = (li: number, pos: number) => {
    const line = lines[li];
    const next = lines[li + 1];
    if (!wordsOf(li).length || pos < line.t - LEAD_MS) return 0;
    const over = Math.min(next ? next.t : Infinity, line.end + LINGER_MS);
    return pos < over ? 1 : clamp(1 - (pos - over) / FADE_MS, 0, 1);
  };

  const drawStars = (c: SkCanvas, now: number, reduce: boolean) => {
    fill.setImageFilter(null);
    for (const s of stars) {
      const twinkle = reduce ? 1 : 0.55 + 0.45 * Math.sin(now / s.period + s.phase);
      fill.setColor(WHITE);
      fill.setAlphaf(s.alpha * twinkle);
      c.drawCircle(s.x, s.y, s.r, fill);
    }
  };

  const drawLine = (c: SkCanvas, li: number, alpha: number, pos: number, color: string, reduce: boolean) => {
    const ks = wordsOf(li);
    const pts = layout(li);
    const lead = reduce ? 0 : LEAD_MS;
    const accentColor = kit.Skia.Color(color);
    let latest = -1;
    ks.forEach((k, j) => {
      if (words[k].t <= pos) latest = j;
    });

    c.save();
    if (!reduce) c.translate(0, -(1 - alpha) * 26);

    stroke.setStrokeCap(kit.StrokeCap.Round);
    ks.forEach((k, j) => {
      if (j === 0) return;
      const start = words[k].t - lead;
      if (pos < start) return;
      const p = lead ? easeOut(clamp((pos - start) / lead, 0, 1)) : 1;
      const a = pts[j - 1];
      const b = pts[j];
      const tip = { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p };
      const live = j === latest || p < 1;
      stroke.setColor(accentColor);
      stroke.setAlphaf(alpha * (live ? 0.9 : 0.46));
      stroke.setStrokeWidth(live ? 2.4 : 1.8);
      stroke.setImageFilter(live ? glow(color, 12) : null);
      c.drawLine(a.x, a.y, tip.x, tip.y, stroke);
      // A spark running ahead of the line.
      if (p < 1) {
        fill.setColor(WHITE);
        fill.setAlphaf(alpha);
        fill.setImageFilter(glow(color, 16));
        c.drawCircle(tip.x, tip.y, 3, fill);
      }
    });
    stroke.setImageFilter(null);

    ks.forEach((k, j) => {
      const w = words[k];
      if (pos < w.t) return;
      const age = pos - w.t;
      const k01 = clamp(age / APPEAR_MS, 0, 1);
      const shown = alpha * easeOut(k01);
      const current = j === latest && alpha === 1;
      const pt = pts[j];

      if (!reduce && age < RIPPLE_MS) {
        const e = easeOut(age / RIPPLE_MS);
        stroke.setColor(accentColor);
        stroke.setAlphaf(alpha * 0.5 * (1 - e));
        stroke.setStrokeWidth(1.5);
        c.drawCircle(pt.x, pt.y, 5 + e * 34, stroke);
      }

      fill.setColor(current ? accentColor : WHITE);
      fill.setAlphaf(shown);
      fill.setImageFilter(current ? glow(color, 14) : null);
      c.drawCircle(pt.x, pt.y, current ? 4.5 : 3.5, fill);

      const settle = 1 - easeOut(k01);
      const rise = reduce ? 0 : settle * 10;
      const scale = reduce ? 1 : 1 + settle * 0.12;
      fill.setColor(WHITE);
      fill.setAlphaf(shown * (current ? 1 : 0.62));
      fill.setImageFilter(current ? glow(color, 22) : null);
      c.save();
      c.translate(pt.x, pt.y - LABEL_GAP + rise);
      c.scale(scale, scale);
      c.drawText(w.text, -textWidth(k) / 2, 0, fill, font);
      c.restore();
    });
    fill.setImageFilter(null);
    c.restore();
  };

  const drawCircle = (c: SkCanvas, alpha: number, color: string, reduce: boolean, input: FrameInput) => {
    const cx = width / 2;
    const cy = height * 0.465;
    const radius = Math.min(width, height) * 0.16 * input.size;
    const level = env.value;
    const accentColor = kit.Skia.Color(color);

    fill.setImageFilter(null);
    fill.setShader(kit.Skia.Shader.MakeRadialGradient(kit.Skia.Point(cx, cy), radius * 2.4, [accentColor, CLEAR], [0, 1], kit.TileMode.Clamp));
    fill.setAlphaf(alpha * (0.1 + level * 0.16));
    c.drawRect(kit.Skia.XYWHRect(cx - radius * 2.4, cy - radius * 2.4, radius * 4.8, radius * 4.8), fill);
    fill.setShader(null);

    stroke.setImageFilter(null);
    stroke.setColor(WHITE);
    stroke.setAlphaf(alpha * 0.22);
    stroke.setStrokeWidth(1.2);
    c.drawCircle(cx, cy, radius * (0.78 + level * 0.06), stroke);

    const sway = reduce ? 0 : radius * (0.012 + level * 0.03);
    const n = 160;
    const path = kit.Skia.PathBuilder.Make();
    for (let i = 0; i <= n; i++) {
      const u = Math.abs((i / n) * 2 - 1);
      const age = Math.round((1 - u) * (HISTORY - 1));
      const h = reduce ? level : history[(head - 1 - age + HISTORY * 2) % HISTORY];
      const angle = (i / n) * Math.PI * 2 - Math.PI / 2 + spin;
      const wave = 0.6 * Math.sin(2 * angle + phase[0]) + 0.4 * Math.sin(3 * angle - phase[1]);
      const r = radius * (1 + level * 0.08) + h * radius * 0.34 + sway * wave;
      const x = cx + Math.cos(angle) * r;
      const y = cy + Math.sin(angle) * r;
      if (i === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
    path.close();
    const ring = path.detach();
    stroke.setColor(accentColor);
    stroke.setAlphaf(alpha * 0.9);
    stroke.setStrokeWidth(2.2);
    stroke.setStrokeJoin(kit.StrokeJoin.Round);
    stroke.setImageFilter(glow(color, 18));
    c.drawPath(ring, stroke);
    stroke.setImageFilter(null);

    if (!reduce) {
      fill.setColor(WHITE);
      for (let m = 0; m < 3; m++) {
        const a = spin * (1.6 + m * 0.35) + (m * Math.PI * 2) / 3;
        const r = radius * (1.42 + m * 0.12) * (1 + level * 0.06);
        fill.setAlphaf(alpha * (0.35 + level * 0.3));
        c.drawCircle(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2.2, fill);
      }
    }
  };

  const drawBackdrop = (c: SkCanvas, alpha: number, color: string, dt: number, reduce: boolean) => {
    slow += (env.value - slow) * Math.min(1, dt / 2200);
    const target = reduce ? 0.3 * env.value : clamp(0.3 * env.value + 1.8 * Math.max(0, env.value - slow), 0, 1);
    swell += (target - swell) * Math.min(1, dt / (target > swell ? 500 : 2000));
    const cx = width / 2;
    const cy = height * 0.465;
    const r = Math.hypot(width, height) * 0.62;
    fill.setImageFilter(null);
    fill.setShader(kit.Skia.Shader.MakeRadialGradient(kit.Skia.Point(cx, cy), r, [kit.Skia.Color(color), CLEAR], [0, 0.55], kit.TileMode.Clamp));
    fill.setAlphaf(alpha * (0.04 + swell * 0.22));
    c.drawRect(kit.Skia.XYWHRect(0, 0, width, height), fill);
    fill.setShader(null);
  };

  /** Draws one frame; true while something still moves (keep the loop going). */
  return function draw(c: SkCanvas, input: FrameInput): boolean {
    const { now, dt, pos, playing, accent: color, reduce } = input;
    let busy = false;
    let target = 0;
    if (input.backdrop) drawBackdrop(c, circleAlpha, color, dt, reduce);
    drawStars(c, now, reduce);

    const li = indexAt(lines, pos + LEAD_MS);
    let sung = false;
    for (const i of [li - 1, li]) {
      if (i < 0) continue;
      const a = lineAlpha(i, pos);
      if (a <= 0) continue;
      sung = true;
      if (a < 1) busy = true;
      drawLine(c, i, a, pos, color, reduce);
    }

    const ni = indexAt(lines, pos) + 1;
    const wordsSoon = ni < lines.length && wordsOf(ni).length > 0 && lines[ni].t - pos < CIRCLE_EXIT_MS;
    target = !sung && !wordsSoon ? 1 : 0;
    circleAlpha += (target - circleAlpha) * Math.min(1, dt / CIRCLE_FADE_MS);
    env = follow(env, playing ? input.level : 0, dt);
    history[head] = env.value;
    head = (head + 1) % HISTORY;
    if (!reduce && playing) {
      spin += dt * (0.00012 + env.value * 0.00025);
      const drift = dt * (0.0004 + env.value * 0.0012);
      phase[0] += drift;
      phase[1] += drift * 1.37;
    }
    if (circleAlpha > 0.01) drawCircle(c, circleAlpha, color, reduce, input);
    const settling = Math.abs(target - circleAlpha) > 0.01 || env.value > 0.01 || swell > 0.01;
    return playing || busy || settling;
  };
}
