/**
 * Idle: the island at full size on the desk. Phase 0 shows the clock and the
 * date (no PC needed); widgets come in phase 1. Always dark, screen kept on,
 * the content drifts a few points now and then so OLED screens don't keep
 * an image. A tap anywhere goes back.
 */
import { getCalendars } from "expo-localization";
import { useKeepAwake } from "expo-keep-awake";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { language } from "@/i18n";
import { useLink } from "@/link/LinkProvider";
import { accents, island } from "@/theme";

/** How far and how often the content drifts. */
const DRIFT = 10;
const DRIFT_EVERY = 3 * 60_000;

const hour12 = getCalendars()[0]?.uses24hourClock === false;
const timeFormat = new Intl.DateTimeFormat(language, { hour: "numeric", minute: "2-digit", hour12 });
const dateFormat = new Intl.DateTimeFormat(language, { weekday: "long", day: "numeric", month: "long" });

function useMinute() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const d = new Date();
      setNow(d);
      timer = setTimeout(tick, 60_000 - (d.getSeconds() * 1000 + d.getMilliseconds()) + 50);
    };
    tick();
    return () => clearTimeout(timer);
  }, []);
  return now;
}

function useDrift() {
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  useEffect(() => {
    const timer = setInterval(() => {
      setOffset({ x: Math.round((Math.random() * 2 - 1) * DRIFT), y: Math.round((Math.random() * 2 - 1) * DRIFT) });
    }, DRIFT_EVERY);
    return () => clearInterval(timer);
  }, []);
  return offset;
}

export default function Idle() {
  useKeepAwake();
  const { t } = useTranslation();
  const { pc, status } = useLink();
  const now = useMinute();
  const drift = useDrift();
  const { width, height } = useWindowDimensions();
  // The clock fills the short side: big enough to read across a desk.
  const clockSize = Math.round(Math.min(width * 0.24, height * 0.32));
  const time = timeFormat.format(now);
  const date = dateFormat.format(now);
  const connected = status.state === "connected";

  return (
    <Pressable style={s.fill} onPress={() => router.back()} accessibilityRole="button" accessibilityLabel={`${time}, ${date}. ${t("idle.exit")}`}>
      <StatusBar hidden />
      <View style={[s.center, { transform: [{ translateX: drift.x }, { translateY: drift.y }] }]}>
        <Text style={[s.time, { fontSize: clockSize, lineHeight: clockSize * 1.1 }]} allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit>
          {time}
        </Text>
        <Text style={s.date}>{date}</Text>
        {pc && (
          <View style={s.pc}>
            <View style={[s.dot, { backgroundColor: connected ? accents.go : island.fg3 }]} />
            <Text style={s.pcText}>{connected ? pc.name : t("idle.offline")}</Text>
          </View>
        )}
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1, backgroundColor: island.bg },
  center: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  time: { color: island.fg, fontWeight: "300", fontVariant: ["tabular-nums"], letterSpacing: -2 },
  date: { color: island.fg2, fontSize: 22, fontWeight: "500", marginTop: 4 },
  pc: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 28 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  pcText: { color: island.fg3, fontSize: 15 },
});
