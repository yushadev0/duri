/**
 * Idle's widgets, in the colours around them (the clocks are the Deck's too): the clock (digital or
 * analog), the date, the weather, and what's playing on the PC.
 */
import { getCalendars } from "expo-localization";
import { Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudMoon, CloudRain, CloudSnow, CloudSun, MapPinOff, Moon, Music, Sun } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Image, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Line } from "react-native-svg";
import { language } from "@/i18n";
import { useTopic } from "@/link/topics";
import { accents, tileStyles, useTile, type TilePalette } from "@/theme";
import { condition, type WeatherState } from "./weather";

const hour12 = getCalendars()[0]?.uses24hourClock === false;
const formats = {
  time: new Intl.DateTimeFormat(language, { hour: "numeric", minute: "2-digit", hour12 }),
  seconds: new Intl.DateTimeFormat(language, { hour: "numeric", minute: "2-digit", second: "2-digit", hour12 }),
  date: new Intl.DateTimeFormat(language, { weekday: "long", day: "numeric", month: "long" }),
};

/** A time of day, in minutes after midnight, as the device writes it. */
export const timeText = (minutes: number) => formats.time.format(new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60));

/** The time, re-rendered on each second (or minute) boundary, not drifting. */
export function useNow(stepMs: number) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const d = new Date();
      setNow(d);
      timer = setTimeout(tick, stepMs - (d.getTime() % stepMs) + 20);
    };
    tick();
    return () => clearTimeout(timer);
  }, [stepMs]);
  return now;
}

export function DigitalClock({ now, seconds, size }: { now: Date; seconds: boolean; size: number }) {
  const s = useS();
  const text = (seconds ? formats.seconds : formats.time).format(now);
  return (
    <Text
      style={[s.digital, { fontSize: size, lineHeight: size * 1.08 }]}
      allowFontScaling={false}
      numberOfLines={1}
      adjustsFontSizeToFit
      accessibilityLabel={formats.time.format(now)}
    >
      {text}
    </Text>
  );
}

export function AnalogClock({ now, seconds, size }: { now: Date; seconds: boolean; size: number }) {
  const tile = useTile();
  const r = size / 2;
  const sec = now.getSeconds();
  const min = now.getMinutes() + sec / 60;
  const hour = (now.getHours() % 12) + min / 60;
  const hand = (turns: number, length: number) => {
    const a = turns * 2 * Math.PI;
    return { x2: r + Math.sin(a) * length, y2: r - Math.cos(a) * length };
  };
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={formats.time.format(now)}>
      <Svg width={size} height={size}>
        <Circle cx={r} cy={r} r={r - 1} fill={tile.well} stroke={tile.fill} strokeWidth={2} />
        {Array.from({ length: 60 }, (_, i) => {
          const a = (i / 60) * 2 * Math.PI;
          const major = i % 5 === 0;
          const outer = r * 0.92;
          const inner = outer - (major ? r * 0.1 : r * 0.04);
          return (
            <Line
              key={i}
              x1={r + Math.sin(a) * inner}
              y1={r - Math.cos(a) * inner}
              x2={r + Math.sin(a) * outer}
              y2={r - Math.cos(a) * outer}
              stroke={major ? tile.fg : tile.fg3}
              strokeWidth={major ? Math.max(2, r * 0.025) : 1}
              strokeLinecap="round"
            />
          );
        })}
        <Line x1={r} y1={r} {...hand(hour / 12, r * 0.5)} stroke={tile.fg} strokeWidth={r * 0.05} strokeLinecap="round" />
        <Line x1={r} y1={r} {...hand(min / 60, r * 0.76)} stroke={tile.fg} strokeWidth={r * 0.032} strokeLinecap="round" />
        {seconds && <Line x1={r} y1={r} {...hand(sec / 60, r * 0.84)} stroke={tile.paint(accents.timer)} strokeWidth={Math.max(1.5, r * 0.012)} strokeLinecap="round" />}
        <Circle cx={r} cy={r} r={r * 0.035} fill={seconds ? tile.paint(accents.timer) : tile.fg} />
      </Svg>
    </View>
  );
}

export function DateLine({ now, size = 22 }: { now: Date; size?: number }) {
  const s = useS();
  return <Text style={[s.date, { fontSize: size }]}>{formats.date.format(now)}</Text>;
}

const ICONS = {
  clear: [Sun, Moon],
  partly: [CloudSun, CloudMoon],
  cloudy: [Cloud, Cloud],
  fog: [CloudFog, CloudFog],
  drizzle: [CloudDrizzle, CloudDrizzle],
  rain: [CloudRain, CloudRain],
  snow: [CloudSnow, CloudSnow],
  storm: [CloudLightning, CloudLightning],
} as const;

/** The icon for a WMO code, and its colour: yellow for the sun, else the text's. */
export function weatherIcon(code: number, isDay: boolean, tile: TilePalette) {
  const cond = condition(code);
  return { Icon: ICONS[cond][isDay ? 0 : 1], color: isDay && (cond === "clear" || cond === "partly") ? tile.paint(accents.notes) : tile.fg };
}

export function WeatherWidget({ state }: { state: WeatherState }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  if (state.kind === "off") return null;
  if (state.kind !== "ready") {
    const text = state.kind === "loading" ? t("idle.weatherLoading") : state.kind === "error" ? t("idle.weatherError") : t("idle.locationOff");
    return (
      <View style={s.widget}>
        {state.kind === "needsPermission" || state.kind === "denied" ? <MapPinOff size={22} color={tile.fg3} /> : <Cloud size={22} color={tile.fg3} />}
        <Text style={s.widgetSub}>{text}</Text>
      </View>
    );
  }
  const w = state.weather;
  const { Icon, color } = weatherIcon(w.code, w.isDay, tile);
  const label = t(`idle.weather.${condition(w.code)}`);
  return (
    <View
      style={s.widget}
      accessible
      accessibilityLabel={`${w.place ? `${w.place}, ` : ""}${w.temperature}${w.unit}, ${label}, ${t("idle.highLowSpoken", { high: w.high, low: w.low })}`}
    >
      <Icon size={34} color={color} />
      <View>
        <Text style={s.temperature}>{w.temperature}°</Text>
        <Text style={s.widgetSub} numberOfLines={1}>
          {label} · {t("idle.highLow", { high: w.high, low: w.low })}
        </Text>
        {w.place && (
          <Text style={s.widgetSub} numberOfLines={1}>
            {w.place}
          </Text>
        )}
      </View>
    </View>
  );
}

export function NowPlayingWidget() {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const state = useTopic("music.state");
  const artwork = useTopic("music.artwork");
  if (!state?.available || !state.title) return null;
  const cover = artwork?.trackKey === state.trackKey ? artwork.dataUrl : null;
  const accent = artwork?.trackKey === state.trackKey ? tile.tint(artwork.accent) : tile.accents.music;
  return (
    <View style={s.widget} accessible accessibilityLabel={t("idle.nowPlaying", { title: state.title, artist: state.artist })}>
      {cover ? (
        <Image source={{ uri: cover }} style={s.cover} />
      ) : (
        <View style={[s.cover, s.coverEmpty]}>
          <Music size={22} color={accent} />
        </View>
      )}
      <View style={s.nowText}>
        <Text style={s.widgetTitle} numberOfLines={1}>
          {state.title}
        </Text>
        {!!state.artist && (
          <Text style={[s.widgetSub, { color: accent }]} numberOfLines={1}>
            {state.artist}
          </Text>
        )}
      </View>
    </View>
  );
}

const useS = tileStyles((tile) => ({
  digital: { color: tile.fg, fontWeight: "300", fontVariant: ["tabular-nums"], letterSpacing: -2, textAlign: "center" },
  date: { color: tile.fg2, fontWeight: "500", textAlign: "center" },
  widget: { flexDirection: "row", alignItems: "center", gap: 14, minWidth: 0, maxWidth: 360 },
  temperature: { color: tile.fg, fontSize: 30, fontWeight: "500", fontVariant: ["tabular-nums"] },
  widgetTitle: { color: tile.fg, fontSize: 17, fontWeight: "600" },
  widgetSub: { color: tile.fg2, fontSize: 15 },
  cover: { width: 56, height: 56, borderRadius: 10 },
  coverEmpty: { backgroundColor: tile.well, alignItems: "center", justifyContent: "center" },
  nowText: { flexShrink: 1, gap: 2 },
}));
