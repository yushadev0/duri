/**
 * The Deck's Stopwatch and Timer widgets: the island's own (`timers`,
 * src-tauri/src/apps/timers.rs), so a timer started here shows on the island
 * and the other way round. Times are the PC's, counted here from where they
 * end or began: nothing comes from the PC while they run.
 */
import type { Timer } from "@duri/protocol";
import * as Haptics from "expo-haptics";
import { Flag, Hourglass, Pause, Play, Plus, RotateCcw, Timer as TimerIcon, X, type LucideIcon } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { useNow } from "@/idle/widgets";
import { useLink } from "@/link/LinkProvider";
import { accents, tileStyles, type, useTile } from "@/theme";
import { clockText, orderTimers, remaining } from "./format";
import type { Size } from "./grid";
import { useNewTopic } from "./mixer";
import type { Options } from "./options";
import { setOptions } from "./store";
import { T } from "./T";
import { Tap } from "./Tap";
import { Wheel } from "./Wheel";

/** The island's. */
const MAX_TIMERS = 8;

interface Props {
  size: Size;
  width: number;
  height: number;
  options?: Options;
}

/** The PC's clock, ticking here: every `step` ms while something runs, else once a minute. */
function usePcNow(running: boolean, step: number) {
  const { clockOffset } = useLink();
  return useNow(running ? step : 60_000).getTime() + clockOffset;
}

function useSend() {
  const { call } = useLink();
  return (method: Parameters<typeof call>[0], args?: object) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    (call as (m: string, a?: object) => Promise<unknown>)(method, args).catch(() => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    });
  };
}

function Round({ Icon, label, color, onPress, big }: { Icon: LucideIcon; label: string; color?: string; onPress?(): void; big?: boolean }) {
  const s = useS();
  const tile = useTile();
  const side = big ? 52 : 44;
  return (
    <Tap label={label} onPress={onPress} disabled={!onPress} style={[s.round, { width: side, height: side, borderRadius: side / 2 }, !onPress && s.dim]}>
      <Icon size={big ? 24 : 20} color={color ? tile.paint(color) : tile.fg} fill={Icon === Play || Icon === Pause ? (color ? tile.paint(color) : tile.fg) : "none"} />
    </Tap>
  );
}

/** Why there is nothing to show, or null. */
function useNote(data: unknown, live: boolean, old: boolean) {
  const { t } = useTranslation();
  if (old) return t("deck.power.update");
  if (!data && !live) return t("deck.power.offline");
  return null;
}

// ---------------------------------------------------------------------------
// Stopwatch

export function StopwatchWidget({ size, height }: Props) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const { data, live, old } = useNewTopic("timers");
  const send = useSend();
  const w = data?.stopwatch;
  const running = !!w?.runningSince;
  const pcNow = usePcNow(running, 100);
  const elapsed = w ? w.accumulatedMs + (w.runningSince ? Math.max(0, pcNow - w.runningSince) : 0) : 0;
  const note = useNote(data, live, old);
  const can = live && !!data;
  const name = t("deck.widgets.stopwatch");
  const go = running ? () => send("stopwatch.pause") : () => send("stopwatch.start");
  const goLabel = t(running ? "deck.timers.stop" : "deck.timers.start");
  const time = clockText(elapsed, true);
  const label = `${name}, ${time}`;

  if (size === "1x1") {
    return (
      <Tap label={label} hint={note ?? goLabel} onPress={can ? go : undefined} style={[s.center, !can && s.dim]}>
        <Head Icon={TimerIcon} color={running ? accents.go : accents.timer} text={name} />
        <T style={[s.time, { fontSize: Math.round(height * 0.2) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1}>
          {time}
        </T>
        {note && (
          <T style={s.sub} numberOfLines={2}>
            {note}
          </T>
        )}
      </Tap>
    );
  }

  const side = w && (running ? { Icon: Flag, label: t("deck.timers.lap"), press: () => send("stopwatch.lap") } : { Icon: RotateCcw, label: t("deck.timers.reset"), press: () => send("stopwatch.reset") });
  const buttons = (
    <View style={s.buttons}>
      <Round Icon={side?.Icon ?? RotateCcw} label={side?.label ?? t("deck.timers.reset")} onPress={can && elapsed > 0 ? side?.press : undefined} big={size === "2x2"} />
      <Round Icon={running ? Pause : Play} label={goLabel} color={running ? accents.timer : accents.go} onPress={can ? go : undefined} big={size === "2x2"} />
    </View>
  );
  if (size === "2x1") {
    return (
      <View style={[s.wide, !can && s.dim]}>
        <View style={s.grow} accessible accessibilityLabel={note ? `${label}, ${note}` : label}>
          <Head Icon={TimerIcon} color={running ? accents.go : accents.timer} text={name} />
          <T style={[s.time, { fontSize: Math.round(height * 0.3) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1}>
            {time}
          </T>
          {note && (
            <T style={s.sub} numberOfLines={1}>
              {note}
            </T>
          )}
        </View>
        {buttons}
      </View>
    );
  }

  // Laps, the newest first, each with its own time.
  const laps = w?.laps ?? [];
  const room = Math.max(0, Math.floor((height - 170) / 30));
  const rows = laps
    .map((at, i) => ({ n: i + 1, split: at - (laps[i - 1] ?? 0) }))
    .reverse()
    .slice(0, room);
  return (
    <View style={[s.pad, !can && s.dim]}>
      <View accessible accessibilityLabel={note ? `${label}, ${note}` : label}>
        <Head Icon={TimerIcon} color={running ? accents.go : accents.timer} text={name} />
        <T style={[s.time, { fontSize: Math.round(height * 0.17) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1}>
          {time}
        </T>
        {note && <T style={s.sub}>{note}</T>}
      </View>
      {buttons}
      {rows.map((l) => (
        <View key={l.n} style={s.lap}>
          <T style={s.sub}>{t("deck.timers.lapN", { n: l.n })}</T>
          <T style={s.lapTime}>{clockText(l.split, true)}</T>
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Timer

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const HOURS = range(0, 23);
const SIXTY = range(0, 59);
/** The narrow wheel's minutes. */
const WIDE_MINUTES = range(1, 90);
const DEFAULT_MS = 5 * 60_000;

export function TimerWidget({ id, size, width, height, options }: Props & { id: string }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const { data, live, old } = useNewTopic("timers");
  const send = useSend();
  const list = data?.timers ?? [];
  const pcNow = usePcNow(list.some((x) => x.state === "running"), 1000);
  const left = (x: Timer) => remaining(x, pcNow);
  const timers = orderTimers(list, left);
  const note = useNote(data, live, old);
  const can = live && !!data;
  const name = t("deck.widgets.timer");
  const lastMs = options?.lastMs ?? DEFAULT_MS;
  // What the wheels show; the tile keeps the last one started.
  const [pick, setPick] = useState(lastMs);
  const [picking, setPicking] = useState(false);
  const full = list.length >= MAX_TIMERS;
  const start = (ms: number) => {
    if (!can || full || ms < 1000) return;
    send("timer.start", { durationMs: ms });
    if (ms !== lastMs) setOptions(id, { ...options, lastMs: ms });
    setPicking(false);
  };
  const startLabel = (ms: number) => t("deck.timers.startFor", { length: clockText(ms) });

  /** What a tap does to a timer: pause, resume, or put a finished one away. */
  const act = (x: Timer) => (x.state === "running" ? { Icon: Pause, label: t("deck.timers.pause"), press: () => send("timer.pause", { id: x.id }) } : x.state === "paused" ? { Icon: Play, label: t("deck.timers.resume"), press: () => send("timer.resume", { id: x.id }) } : { Icon: RotateCcw, label: t("deck.timers.repeat"), press: () => send("timer.restart", { id: x.id }) });
  const title = (x: Timer) => x.label ?? clockText(x.durationMs);
  const colorOf = (x: Timer) => (x.state === "paused" ? tile.fg2 : tile.tint(x.state === "finished" ? accents.stop : accents.timer));
  const shown = (x: Timer) => (x.state === "finished" ? t("deck.timers.done") : clockText(left(x)));
  const say = (x: Timer) => `${title(x)}, ${x.state === "paused" ? `${t("deck.timers.paused")}, ` : ""}${shown(x)}`;
  const head = <Head Icon={Hourglass} color={accents.timer} text={name} />;

  const first = timers[0];
  if (size === "1x1") {
    // Nothing running: a tap starts the last length again.
    if (!first) {
      return (
        <Tap label={`${name}, ${startLabel(lastMs)}`} hint={note ?? undefined} onPress={can && !full ? () => start(lastMs) : undefined} style={[s.center, !can && s.dim]}>
          {head}
          <T style={[s.time, { fontSize: Math.round(height * 0.22) }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1}>
            {clockText(lastMs)}
          </T>
          <T style={s.sub} numberOfLines={2}>
            {note ?? t("deck.timers.start")}
          </T>
        </Tap>
      );
    }
    // A finished one is put away with a tap: Repeat is on the larger sizes.
    const press = first.state === "finished" ? () => send("timer.remove", { id: first.id }) : act(first).press;
    return (
      <Tap label={say(first)} hint={first.state === "finished" ? t("deck.timers.dismiss") : act(first).label} onPress={can ? press : undefined} style={[s.center, !can && s.dim]}>
        <Head Icon={Hourglass} color={first.state === "paused" ? undefined : first.state === "finished" ? accents.stop : accents.timer} text={title(first)} />
        <T style={[s.time, { fontSize: Math.round(height * 0.22) }, first.state === "paused" && s.paused]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1}>
          {shown(first)}
        </T>
        {timers.length > 1 && <T style={s.sub}>{t("deck.agents.more", { count: timers.length - 1 })}</T>}
      </Tap>
    );
  }

  const row = (x: Timer, big: boolean) => {
    const a = act(x);
    const away = x.state === "finished" ? t("deck.timers.dismiss") : t("deck.timers.cancel");
    return (
      <View key={x.id} style={big ? s.wideRow : s.row}>
        <View style={s.grow} accessible accessibilityLabel={say(x)}>
          <T style={[s.label, { color: colorOf(x) }]} numberOfLines={1}>
            {title(x)}
          </T>
          <T style={[s.time, { fontSize: big ? Math.round(height * 0.3) : 26 }, x.state === "paused" && s.paused]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1}>
            {shown(x)}
          </T>
        </View>
        <Round Icon={X} label={away} onPress={can ? () => send("timer.remove", { id: x.id }) : undefined} />
        <Round Icon={a.Icon} label={a.label} color={accents.timer} onPress={can ? a.press : undefined} />
      </View>
    );
  };

  if (size === "2x1") {
    if (first) return <View style={[s.wide, !can && s.dim]}>{row(first, true)}</View>;
    // Minutes on a sideways wheel, as many as fit beside the start button.
    const minutes = Math.min(90, Math.max(1, Math.round(pick / 60_000)));
    const step = 44;
    const room = width - 32 - 44 - 12;
    const count = Math.max(3, Math.floor(room / step) - (Math.floor(room / step) % 2 === 0 ? 1 : 0));
    return (
      <View style={[s.wide, !can && s.dim]}>
        <View style={s.grow}>
          <Wheel horizontal values={WIDE_MINUTES} value={minutes} onChange={(m) => setPick(m * 60_000)} step={step} shown={count} unit={t("deck.timers.unitM")} fontSize={22} />
          <T style={s.sub} numberOfLines={1}>
            {note ?? t("deck.timers.unitM")}
          </T>
        </View>
        <Round Icon={Play} label={startLabel(minutes * 60_000)} color={accents.go} onPress={can && !full ? () => start(minutes * 60_000) : undefined} />
      </View>
    );
  }

  // Hours, minutes and seconds on three wheels, as iOS's timer has them.
  if (!timers.length || picking) {
    const [h, m, sec] = [Math.floor(pick / 3_600_000), Math.floor((pick % 3_600_000) / 60_000), Math.floor((pick % 60_000) / 1000)];
    const set = (hh: number, mm: number, ss: number) => setPick(hh * 3_600_000 + mm * 60_000 + ss * 1000);
    const step = Math.max(26, Math.min(40, Math.floor((height - 140) / 3)));
    const wheel = (values: number[], value: number, change: (v: number) => void, unit: string) => (
      <View style={s.wheel}>
        <Wheel values={values} value={value} onChange={change} step={step} shown={3} unit={unit} fontSize={Math.round(step * 0.6)} />
        <T style={s.sub}>{unit}</T>
      </View>
    );
    return (
      <View style={[s.pad, !can && s.dim]}>
        <View style={s.headRow}>
          <View style={s.grow}>{head}</View>
          {picking && <Round Icon={X} label={t("deck.timers.cancel")} onPress={() => setPicking(false)} />}
        </View>
        <View style={s.wheels}>
          {wheel(HOURS, h, (v) => set(v, m, sec), t("deck.timers.unitH"))}
          {wheel(SIXTY, m, (v) => set(h, v, sec), t("deck.timers.unitM"))}
          {wheel(SIXTY, sec, (v) => set(h, m, v), t("deck.timers.unitS"))}
        </View>
        {note && <T style={s.sub}>{note}</T>}
        <AddTimer Icon={Play} label={startLabel(pick)} text={t("deck.timers.start")} onPress={can && !full && pick >= 1000 ? () => start(pick) : undefined} />
      </View>
    );
  }

  const room = Math.max(1, Math.floor((height - 90) / 64));
  return (
    <View style={[s.pad, !can && s.dim]}>
      {head}
      {timers.slice(0, room).map((x) => row(x, false))}
      {timers.length > room && <T style={s.sub}>{t("deck.agents.more", { count: timers.length - room })}</T>}
      <View style={s.grow} />
      <AddTimer Icon={Plus} label={t("deck.timers.new")} text={t("deck.timers.new")} onPress={can && !full ? () => setPicking(true) : undefined} />
    </View>
  );
}

/** A tile's name with its icon. */
function Head({ Icon, color, text }: { Icon: LucideIcon; color?: string; text: string }) {
  const s = useS();
  const tile = useTile();
  const c = color ? tile.tint(color) : tile.fg2;
  return (
    <View style={s.head}>
      <Icon size={15} color={c} strokeWidth={2.4} />
      <T style={[s.label, s.shrink, { color: c }]} numberOfLines={1}>
        {text}
      </T>
    </View>
  );
}

function AddTimer({ Icon, label, text, onPress }: { Icon: LucideIcon; label: string; text: string; onPress?(): void }) {
  const s = useS();
  const tile = useTile();
  return (
    <Tap label={label} onPress={onPress} style={[s.add, !onPress && s.dim]}>
      <Icon size={20} color={tile.paint(accents.timer)} fill={Icon === Play ? tile.paint(accents.timer) : "none"} />
      <T style={s.title} numberOfLines={1}>
        {text}
      </T>
    </Tap>
  );
}

const useS = tileStyles((tile) => ({
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 2, paddingHorizontal: 10 },
  wide: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  pad: { flex: 1, padding: 14, gap: 8 },
  grow: { flex: 1, minWidth: 0 },
  dim: { opacity: 0.5 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 56 },
  wideRow: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8 },
  buttons: { flexDirection: "row", gap: 10, justifyContent: "center" },
  round: { alignItems: "center", justifyContent: "center", backgroundColor: tile.fill },
  label: { ...type.footnote, fontWeight: "600", color: tile.fg2 },
  title: { ...type.subhead, fontWeight: "600", color: tile.fg },
  sub: { ...type.footnote, color: tile.fg2, textAlign: "center" },
  time: { fontWeight: "600", color: tile.fg, fontVariant: ["tabular-nums"] },
  paused: { color: tile.fg2 },
  lap: { flexDirection: "row", justifyContent: "space-between", minHeight: 22 },
  lapTime: { ...type.footnote, color: tile.fg, fontVariant: ["tabular-nums"] },
  add: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 14, backgroundColor: tile.fill },
  head: { flexDirection: "row", alignItems: "center", gap: 5, maxWidth: "100%" },
  headRow: { flexDirection: "row", alignItems: "center", minHeight: 44 },
  shrink: { flexShrink: 1 },
  wheels: { flexDirection: "row", justifyContent: "center", gap: 6 },
  wheel: { alignItems: "center", gap: 2 },
}));
