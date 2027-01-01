/**
 * The Deck's FPS widget: frames a second of a program on the PC, the one in
 * front unless one is chosen on its back (`system.fps`,
 * src-tauri/src/remote/fps.rs). The PC counts only while one is on the Deck.
 * The first time, the PC has to be allowed to count, behind a UAC prompt
 * there (`fps.allow`).
 */
import type { FpsState } from "@duri/protocol";
import * as Haptics from "expo-haptics";
import { Gauge } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { useLink } from "@/link/LinkProvider";
import { accents, tileStyles, type, useTile } from "@/theme";
import type { Size } from "./grid";
import { useNewTopic } from "./mixer";
import type { Options } from "./options";
import { Graph } from "./system";
import { T } from "./T";
import { Tap } from "./Tap";

export const FPS_COLOR = accents.go;
/** Seconds the graph shows, as the system widgets' do. */
const LENGTH = 60;

/** "Cyberpunk2077.exe" → "Cyberpunk2077". */
export const appName = (exe: string) => exe.replace(/\.exe$/i, "");

/** The app a tile follows: the chosen one, else the one in front, else the fastest. */
export function pickApp(state: FpsState | undefined, game?: string) {
  const apps = state?.apps ?? [];
  if (game) return apps.find((a) => a.name.toLowerCase() === game.toLowerCase()) ?? null;
  return apps.find((a) => a.foreground) ?? apps[0] ?? null;
}

type Asking = "asking" | "declined" | "failed" | null;

export function FpsWidget({ size, height, options }: { size: Size; width: number; height: number; options?: Options }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const { call } = useLink();
  const { data, live, old } = useNewTopic("system.fps");
  const [asking, setAsking] = useState<Asking>(null);
  const app = pickApp(data, options?.game);
  const name = options?.game ? appName(options.game) : app ? appName(app.name) : null;

  // The last minute of the app followed, a value a second.
  const past = useRef<{ name: string | null; values: number[] }>({ name: null, values: [] });
  useEffect(() => {
    if (!data) return;
    if (past.current.name !== name) past.current = { name, values: [] };
    past.current.values = [...past.current.values.slice(1 - LENGTH), app?.fps ?? 0];
  }, [data, name, app?.fps]);

  const allow = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setAsking("asking");
    call("fps.allow")
      .then(() => setAsking(null))
      .catch((e: Error) => setAsking(e.message === "declined" ? "declined" : "failed"));
  };

  const color = tile.tint(FPS_COLOR);
  const head = (
    <View style={s.head}>
      <Gauge size={15} color={color} strokeWidth={2.4} />
      <T style={[s.label, s.shrink, { color }]} numberOfLines={1}>
        {name ?? t("deck.widgets.fps")}
      </T>
    </View>
  );

  // Not counting yet: why, and the way there.
  const note = old ? t("deck.power.update") : !live && !data ? t("deck.power.offline") : null;
  if (note || (data && !data.allowed)) {
    const text = note ?? (asking ? t(`deck.fps.${asking}`) : t("deck.fps.allow"));
    return (
      <Tap label={`${t("deck.widgets.fps")}, ${text}`} hint={note ? undefined : t("deck.fps.allowHint")} onPress={note || asking === "asking" ? undefined : allow} style={[s.center, !live && s.dim]}>
        {head}
        <T style={[s.title, s.middle]} numberOfLines={size === "1x1" ? 3 : 2}>
          {text}
        </T>
        {size === "2x2" && !note && <T style={[s.sub, s.middle]}>{t("deck.fps.allowHint")}</T>}
      </Tap>
    );
  }

  const value = app ? String(app.fps) : "–";
  const spoken = app ? t("deck.fps.spoken", { name, fps: app.fps }) : t("deck.fps.none");
  const number = (px: number) => (
    <View style={s.row}>
      <T style={[s.value, { fontSize: px }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1}>
        {value}
      </T>
      <T style={s.unit}>FPS</T>
    </View>
  );
  const sub = !app && (
    <T style={s.sub} numberOfLines={2}>
      {options?.game ? t("deck.fps.closed") : t("deck.fps.none")}
    </T>
  );
  const graph = <Graph max={Math.max(60, ...past.current.values) * 1.1} lines={[{ values: past.current.values, color }]} />;

  if (size === "1x1") {
    return (
      <View style={[s.center, !live && s.dim]} accessible accessibilityLabel={spoken}>
        {head}
        {number(Math.round(height * 0.3))}
        {sub}
      </View>
    );
  }
  return (
    <View style={[s.pad, !live && s.dim]} accessible accessibilityLabel={spoken}>
      {head}
      {number(size === "2x2" ? 56 : Math.round(height * 0.34))}
      {sub}
      {graph}
    </View>
  );
}

const useS = tileStyles((tile) => ({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 10 },
  pad: { flex: 1, padding: 12, gap: 4 },
  dim: { opacity: 0.5 },
  head: { flexDirection: "row", alignItems: "center", gap: 5, maxWidth: "100%" },
  shrink: { flexShrink: 1 },
  row: { flexDirection: "row", alignItems: "baseline", gap: 4 },
  middle: { textAlign: "center" },
  label: { ...type.footnote, fontWeight: "600", color: tile.fg2 },
  title: { ...type.subhead, fontWeight: "600", color: tile.fg },
  sub: { ...type.footnote, color: tile.fg2 },
  value: { fontWeight: "700", color: tile.fg, fontVariant: ["tabular-nums"] },
  unit: { ...type.footnote, fontWeight: "700", color: tile.fg2 },
}));
