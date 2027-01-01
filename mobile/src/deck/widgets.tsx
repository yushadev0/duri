/**
 * The Deck's tiles: widgets, and the buttons made on the PC. Each comes in
 * 1×1, 2×1 and 2×2, and a larger widget shows more. Drawn in the theme's
 * tile colours (`useTile`); a fixed colour goes through `tile.tint` first.
 *
 * Text grows with the system's setting up to a point: a tile's size is fixed.
 */
import { deckColor, deckIcon } from "@duri/protocol";
import * as Haptics from "expo-haptics";
import { getCalendars } from "expo-localization";
import { router } from "expo-router";
import { Activity, AudioLines, Bot, Thermometer, Hourglass, Timer as TimerIcon, CalendarDays, ChevronsUpDown, CircleAlert, Clock, Cloud, Cpu, FileUp, Gauge, HardDrive, MapPinOff, MemoryStick, MicVocal, Network as NetworkIcon, Music, Pause, Play, SkipBack, SkipForward, Square, Volume2, VolumeX, type LucideIcon } from "lucide-react-native";
import { useContext, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AccessibilityInfo, Alert, Animated, Easing, Image, Linking, StyleSheet, Text, View } from "react-native";
import { Slider } from "@/components/Slider";
import { useVolume, volumeIcon } from "@/components/VolumeControl";
import { FilesTile } from "@/files/FilesCard";
import { language } from "@/i18n";
import { askForLocation, condition, useWeather, type Weather as WeatherData } from "@/idle/weather";
import { AnalogClock, DigitalClock, useNow, weatherIcon } from "@/idle/widgets";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { accents, island, tileStyles, type, useTile } from "@/theme";
import { DeckContext } from "./context";
import { splitOutput } from "./format";
import { monthWeeks, type Item, type Join, type Size, type WidgetKind } from "./grid";
import { DECK_ICON_VIEWS } from "./icons";
import { POWER_LOOKS, PowerTile } from "./PowerTile";
import { LevelTile } from "./LevelTile";
import { Backdrop, LyricsWidget } from "./LyricsWidget";
import { AgentsWidget } from "./agents";
import { FPS_COLOR, FpsWidget } from "./fps";
import { StopwatchWidget, TimerWidget } from "./timers";
import { MIXER_COLOR, MixerWidget, useWanted } from "./mixer";
import { difference, timeIn, type Options } from "./options";
import { SYSTEM_COLORS, SystemWidget } from "./system";
import { T } from "./T";
import { Tap } from "./Tap";

export const WIDGET_ICONS: Record<WidgetKind, { Icon: LucideIcon; color: string }> = {
  clock: { Icon: Clock, color: accents.timer },
  date: { Icon: CalendarDays, color: accents.stop },
  weather: { Icon: Cloud, color: accents.clipboard },
  music: { Icon: Music, color: accents.music },
  lyrics: { Icon: MicVocal, color: accents.sessions },
  volume: { Icon: Volume2, color: "#ffffff" },
  mixer: { Icon: AudioLines, color: MIXER_COLOR },
  files: { Icon: FileUp, color: accents.files },
  agents: { Icon: Bot, color: accents.sessions },
  stopwatch: { Icon: TimerIcon, color: accents.go },
  timer: { Icon: Hourglass, color: accents.timer },
  fps: { Icon: Gauge, color: FPS_COLOR },
  system: { Icon: Activity, color: SYSTEM_COLORS.system },
  cpu: { Icon: Cpu, color: SYSTEM_COLORS.cpu },
  gpu: { Icon: Gauge, color: SYSTEM_COLORS.gpu },
  ram: { Icon: MemoryStick, color: SYSTEM_COLORS.ram },
  network: { Icon: NetworkIcon, color: SYSTEM_COLORS.network },
  disk: { Icon: HardDrive, color: SYSTEM_COLORS.disk },
  temp: { Icon: Thermometer, color: SYSTEM_COLORS.temp },
  ...POWER_LOOKS,
};

interface Props {
  /** The tile's. */
  id: string;
  options?: Options;
  size: Size;
  width: number;
  height: number;
  /** Drawn as one with the tile above or below. */
  join?: Join;
}

export function Tile({ item, ...props }: Omit<Props, "id" | "size" | "options"> & { item: Item }) {
  return item.kind === "button" ? <ButtonTile button={item.button} id={item.id} size={item.size} {...props} /> : <Widget kind={item.kind} id={item.id} options={item.options} size={item.size} {...props} />;
}

function Widget({ kind, ...props }: Props & { kind: WidgetKind }) {
  switch (kind) {
    case "clock":
      return <ClockWidget {...props} />;
    case "date":
      return <DateWidget {...props} />;
    case "weather":
      return <Weather {...props} />;
    case "music":
      return <MusicWidget {...props} />;
    case "lyrics":
      return <LyricsWidget {...props} />;
    case "volume":
      return <VolumeWidget {...props} />;
    case "mixer":
      return <MixerWidget {...props} />;
    case "files":
      return <FilesTile {...props} />;
    case "agents":
      return <AgentsWidget {...props} />;
    case "stopwatch":
      return <StopwatchWidget {...props} />;
    case "timer":
      return <TimerWidget {...props} />;
    case "fps":
      return <FpsWidget {...props} />;
    case "sleep":
    case "shutdown":
      return <PowerTile kind={kind} {...props} />;
    default:
      return <SystemWidget kind={kind} {...props} />;
  }
}

function ClockWidget({ size, width, height, options }: Props) {
  const s = useS();
  const { t } = useTranslation();
  const seconds = options?.seconds ?? size === "2x2";
  const here = useNow(seconds ? 1000 : 60_000);
  const city = options?.city;
  const there = city && timeIn(here, city.zone);
  const now = there || here;
  const analog = options?.look ? options.look === "analog" : size !== "2x1";
  const beside = analog && size === "2x1";

  let far = "";
  if (there) {
    const { days, hours } = difference(here, there);
    const day = days ? t(days > 0 ? "deck.clock.tomorrow" : "deck.clock.yesterday") : t("deck.clock.today");
    far = hours ? t("deck.clock.away", { day, hours }) : t("deck.clock.same");
  }
  // The name under the time, with the difference where there is room.
  const names = there && (
    <View style={beside ? s.grow : s.city}>
      <T style={[size === "1x1" ? s.cityName : s.title, !beside && s.textCenter]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
        {city.name}
      </T>
      {size !== "1x1" && (
        <T style={[s.sub, !beside && s.textCenter]} numberOfLines={beside ? 2 : 1} adjustsFontSizeToFit minimumFontScale={0.75}>
          {far}
        </T>
      )}
    </View>
  );
  const room = there && !beside ? (size === "1x1" ? 20 : 44) : 0;
  const face = analog ? (
    <AnalogClock now={now} seconds={seconds} size={Math.min(width, height - room) - 20} />
  ) : (
    // As wide as the tile, and a new text when the seconds come or go, so it is never cut to the width of the one before.
    <View key={seconds ? "seconds" : "minutes"} style={s.city}>
      <DigitalClock now={now} seconds={seconds} size={Math.round(Math.min((height - room) * 0.5, width * (seconds ? 0.2 : 0.28)))} />
    </View>
  );
  return (
    <View
      style={beside && there ? [s.pad, s.row] : [s.center, s.padSides]}
      accessible={!!there}
      accessibilityLabel={there ? `${city.name}, ${dates.time.format(now)}, ${far}` : undefined}
    >
      {face}
      {names}
      {/* The largest digital clock has room for the day too. */}
      {!there && !analog && size === "2x2" && <T style={s.clockDate}>{dates.dayMonth.format(now)}</T>}
    </View>
  );
}

/** "15", or "3 PM" where the clock has twelve hours. The hour is the place's own. */
const hourFormat = new Intl.DateTimeFormat(language, { hour: "numeric", hour12: getCalendars()[0]?.uses24hourClock === false });
const hourText = (hour: string) => hourFormat.format(new Date(`${hour}:00`));

const firstWeekday = getCalendars()[0]?.firstWeekday ?? 2;
const dates = {
  time: new Intl.DateTimeFormat(language, { hour: "numeric", minute: "2-digit" }),
  short: new Intl.DateTimeFormat(language, { weekday: "short" }),
  weekday: new Intl.DateTimeFormat(language, { weekday: "long" }),
  narrow: new Intl.DateTimeFormat(language, { weekday: "narrow" }),
  month: new Intl.DateTimeFormat(language, { month: "long" }),
  monthYear: new Intl.DateTimeFormat(language, { month: "long", year: "numeric" }),
  dayMonth: new Intl.DateTimeFormat(language, { weekday: "long", day: "numeric", month: "long" }),
  full: new Intl.DateTimeFormat(language, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
};
/** The weekdays' initials, from the first day of the week here (1 November 2026 is a Sunday). */
const initials = Array.from({ length: 7 }, (_, i) => dates.narrow.format(new Date(2026, 10, 1 + ((firstWeekday - 1 + i) % 7))));
/** "Pazartesi" in red capitals: the locale's own, so Turkish i becomes İ. */
const capitals = (text: string) => text.toLocaleUpperCase(language);

function DateWidget({ size, width, height }: Props) {
  const s = useS();
  const now = useNow(60_000);
  const label = dates.full.format(now);
  if (size === "2x2") {
    const weeks = monthWeeks(now.getFullYear(), now.getMonth(), firstWeekday);
    const row = Math.floor((height - 24 - 24) / 7);
    const font = Math.min(18, Math.round(row * 0.55));
    return (
      <View style={s.pad} accessible accessibilityLabel={label}>
        <Text allowFontScaling={false} style={[s.red, s.monthTitle]} numberOfLines={1}>
          {capitals(dates.monthYear.format(now))}
        </Text>
        <View style={[s.week, { height: row }]}>
          {initials.map((d, i) => (
            <View key={i} style={s.dayBox}>
              <Text allowFontScaling={false} style={[s.initial, { fontSize: Math.max(11, font - 2) }]}>
                {d}
              </Text>
            </View>
          ))}
        </View>
        {weeks.map((week, i) => (
          <View key={i} style={[s.week, { height: row }]}>
            {week.map((day, j) => {
              const today = day === now.getDate();
              return (
                <View key={j} style={s.dayBox}>
                  {today && <View style={[s.today, { width: row, height: row, borderRadius: row / 2 }]} />}
                  <Text allowFontScaling={false} style={[s.day, { fontSize: font }, today && s.todayText]}>
                    {day ?? ""}
                  </Text>
                </View>
              );
            })}
          </View>
        ))}
      </View>
    );
  }
  const day = (
    <Text allowFontScaling={false} style={[s.bigDay, { fontSize: Math.round(height * 0.4), lineHeight: Math.round(height * 0.46) }]}>
      {now.getDate()}
    </Text>
  );
  if (size === "2x1") {
    return (
      <View style={[s.pad, s.row]} accessible accessibilityLabel={label}>
        {day}
        <View style={s.grow}>
          <T style={s.red} numberOfLines={1} adjustsFontSizeToFit>
            {capitals(dates.weekday.format(now))}
          </T>
          <T style={s.title} numberOfLines={1} adjustsFontSizeToFit>
            {dates.month.format(now)}
          </T>
          <T style={s.sub}>{now.getFullYear()}</T>
        </View>
      </View>
    );
  }
  return (
    <View style={[s.center, s.tight]} accessible accessibilityLabel={label}>
      <T style={s.red} numberOfLines={1}>
        {capitals(dates.short.format(now))}
      </T>
      {day}
      <T style={[s.sub, { maxWidth: width - 16 }]} numberOfLines={1} adjustsFontSizeToFit>
        {dates.month.format(now)}
      </T>
    </View>
  );
}

function Weather({ size, width, height, options }: Props) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const state = useWeather(true, options?.city);

  if (state.kind !== "ready") {
    const off = state.kind === "needsPermission" || state.kind === "denied";
    const text = off ? t(size === "1x1" ? "deck.allow" : "deck.allowLocation") : t(state.kind === "error" ? "idle.weatherError" : "idle.weatherLoading");
    // Asked from the tile itself, when the person taps it.
    const allow = async () => {
      if (await askForLocation().catch(() => false)) return;
      Alert.alert(t("idleSettings.locationTitle"), t("idleSettings.locationText"), [
        { text: t("pc.cancel"), style: "cancel" },
        { text: t("pair.openSettings"), onPress: () => Linking.openSettings() },
      ]);
    };
    const Icon = off ? MapPinOff : Cloud;
    return (
      <Tap label={off ? t("deck.allowLocation") : text} onPress={off ? allow : undefined} style={[s.center, s.padSides]}>
        <Icon size={26} color={off ? tile.accents.clipboard : tile.fg2} />
        <T style={[s.sub, s.textCenter]} numberOfLines={2}>
          {text}
        </T>
      </Tap>
    );
  }

  const w = state.weather;
  const now = weatherIcon(w.code, w.isDay, tile);
  const cond = t(`idle.weather.${condition(w.code)}`);
  const highLow = t("idle.highLow", { high: w.high, low: w.low });
  const label = `${w.place ? `${w.place}, ` : ""}${w.temperature}${w.unit}, ${cond}, ${t("idle.highLowSpoken", { high: w.high, low: w.low })}`;
  if (size === "1x1") {
    return (
      <View style={s.center} accessible accessibilityLabel={label}>
        <now.Icon size={Math.round(height * (options?.city ? 0.28 : 0.32))} color={now.color} />
        <T style={s.temperature}>{w.temperature}°</T>
        {options?.city && (
          <T style={[s.cityName, s.padSides]} numberOfLines={1}>
            {options.city.name}
          </T>
        )}
      </View>
    );
  }
  const head = (
    <View style={s.row}>
      <now.Icon size={40} color={now.color} />
      <T style={[s.temperature, s.temperatureBig]}>{w.temperature}°</T>
      <View style={s.grow}>
        <T style={s.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
          {cond}
        </T>
        <T style={s.sub} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
          {highLow}
        </T>
        {w.place && (
          <T style={s.sub} numberOfLines={1}>
            {w.place}
          </T>
        )}
      </View>
    </View>
  );
  if (size === "2x1") {
    return (
      <View style={[s.pad, s.middle]} accessible accessibilityLabel={label}>
        {head}
      </View>
    );
  }
  return (
    <View style={[s.pad, s.spread]} accessible accessibilityLabel={label}>
      {head}
      <Forecast weather={w} days={options?.days ?? 3} width={width - 24} height={height - 24 - HEAD} />
    </View>
  );
}

/** The weather now, at the top of the largest size. */
const HEAD = 58;

/** The next hours and days, or the whole week: each day's range is a bar within the lowest and the highest of those shown. */
function Forecast({ weather, days, width, height }: { weather: WeatherData; days: 3 | 7; width: number; height: number }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  // Today is one of the seven; under the hours, which are today's, the list starts from tomorrow.
  const shown = days === 7 ? weather.days.slice(0, 7) : weather.days.slice(1, 4);
  const hoursHeight = days === 7 ? 0 : 66;
  const row = Math.min(30, Math.floor((height - hoursHeight) / shown.length));
  const low = Math.min(...shown.map((d) => d.low));
  const span = Math.max(1, Math.max(...shown.map((d) => d.high)) - low);
  const hours = weather.hours.slice(0, Math.max(4, Math.floor(width / 42)));
  return (
    <View>
      {days === 3 && (
        <View style={[s.hours, { height: hoursHeight }]}>
          {hours.map((h) => {
            const { Icon, color } = weatherIcon(h.code, h.isDay, tile);
            return (
              <View key={h.hour} style={s.hour}>
                <T style={s.tiny} maxFontSizeMultiplier={1.1}>
                  {hourText(h.hour)}
                </T>
                <Icon size={18} color={color} />
                <T style={s.small} maxFontSizeMultiplier={1.1}>
                  {h.temperature}°
                </T>
              </View>
            );
          })}
        </View>
      )}
      {shown.map((d, i) => {
        const { Icon, color } = weatherIcon(d.code, true, tile);
        return (
          <View key={d.date} style={[s.day7, { height: row }]}>
            {/* Noon, so the date doesn't slip a day in any time zone. */}
            <T style={[s.small, s.dayName]} numberOfLines={1} maxFontSizeMultiplier={1.1}>
              {days === 7 && i === 0 ? t("deck.clock.today") : dates.short.format(new Date(`${d.date}T12:00:00`))}
            </T>
            <Icon size={Math.min(18, row - 3)} color={color} />
            <T style={[s.sub, s.degrees]} maxFontSizeMultiplier={1.1}>
              {d.low}°
            </T>
            <View style={s.range}>
              <View style={[s.rangeFill, { left: `${((d.low - low) / span) * 100}%`, right: `${100 - ((d.high - low) / span) * 100}%` }]} />
            </View>
            <T style={[s.small, s.degrees]} maxFontSizeMultiplier={1.1}>
              {d.high}°
            </T>
          </View>
        );
      })}
    </View>
  );
}

function MusicWidget({ size, width, height, join }: Props) {
  const { t } = useTranslation();
  const { call, status } = useLink();
  const state = useTopic("music.state");
  const artwork = useTopic("music.artwork");
  const live = status.state === "connected";
  const playing = !!state?.available && !!state.title;
  const mine = playing && artwork?.trackKey === state.trackKey;
  const picture = mine ? artwork.dataUrl : null;
  // Joined to the lyrics above, their settings say what shows.
  const cover = join?.bare ? null : picture;
  const backdrop = join && !join.plain && size !== "1x1" ? picture : null;
  // On the cover, darkened, it is white in every theme.
  const own = useTile();
  const tile = (cover && size === "2x2") || backdrop ? island : own;
  const s = useS(tile);
  const accent = mine ? tile.tint(artwork.accent) : tile.accents.music;
  const open = () => router.push("/music");
  const label = playing ? t("idle.nowPlaying", { title: state.title, artist: state.artist }) : t("music.nothingTitle");
  const dim = !live && s.dim;

  if (size === "1x1") {
    return (
      <Tap label={label} hint={t("music.open")} onPress={open} style={[s.center, dim]}>
        {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} /> : <Music size={Math.round(height * 0.36)} color={accent} />}
      </Tap>
    );
  }

  const big = size === "2x2";
  const control = (name: string, command: "toggle" | "next" | "prev", enabled: boolean, Icon: LucideIcon, iconSize: number) => (
    <Tap
      label={name}
      disabled={!enabled || !live}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        call("music.control", { command }).catch(() => {});
      }}
      style={[s.control, big && s.controlBig]}
    >
      <Icon size={iconSize} color={tile.fg} fill={tile.fg} />
    </Tap>
  );
  const controls = playing && (
    <View style={[s.controls, big && s.controlsBig]}>
      {control(t("music.previous"), "prev", state.canPrev, SkipBack, big ? 26 : 20)}
      {control(state.playing ? t("music.pause") : t("music.play"), "toggle", state.canToggle, state.playing ? Pause : Play, big ? 34 : 28)}
      {control(t("music.next"), "next", state.canNext, SkipForward, big ? 26 : 20)}
    </View>
  );
  const names = (
    <>
      <T style={s.title} numberOfLines={playing ? 1 : 2}>
        {playing ? state.title : t("music.nothingTitle")}
      </T>
      {playing && !!state.artist && (
        <T style={[s.sub, { color: big && cover ? tile.fg : accent }]} numberOfLines={1}>
          {state.artist}
        </T>
      )}
    </>
  );

  if (big) {
    return (
      <View style={[s.fill, join?.bare && s.middle, dim]}>
        {!cover && backdrop && join && <Backdrop cover={backdrop} width={width} height={height} join={join} />}
        {cover && (
          <>
            <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} />
            {/* White on this foot is at least 5.7:1, even over a white cover. */}
            <View style={s.foot} />
          </>
        )}
        <Tap label={label} hint={t("music.open")} onPress={open} style={join?.bare ? undefined : s.bigSong}>
          {!cover && !join?.bare && (
            <View style={s.bigIcon}>
              <Music size={Math.round(height * 0.24)} color={accent} />
            </View>
          )}
          <View style={s.bigNames}>{names}</View>
        </Tap>
        {controls}
      </View>
    );
  }
  const side = Math.min(height - 24, Math.round(width * 0.36));
  return (
    <View style={[s.pad, s.row, dim]}>
      {backdrop && join && <Backdrop cover={backdrop} width={width} height={height} join={join} />}
      {!join?.bare && <Tap label={label} hint={t("music.open")} onPress={open}>
        {cover ? (
          <Image source={{ uri: cover }} style={{ width: side, height: side, borderRadius: 12 }} />
        ) : (
          <View style={[s.noCover, { width: side, height: side }]}>
            <Music size={Math.round(side * 0.4)} color={accent} />
          </View>
        )}
      </Tap>}
      <View style={[s.grow, join?.bare && s.bareNames]}>
        <Tap label={label} hint={t("music.open")} hidden={!join?.bare} onPress={open}>
          {names}
        </Tap>
        {controls}
      </View>
    </View>
  );
}

/** Where the sound goes; tapped, the tile turns over to the list. */
function useOutput(id: string) {
  const { settings } = useContext(DeckContext);
  const outputs = useWanted("audio.outputs");
  const current = outputs?.find((o) => o.current);
  return { name: current && splitOutput(current.name).name, choose: () => settings(id) };
}

function VolumeWidget({ id, size }: Props) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const { hold } = useContext(DeckContext);
  const v = useVolume();
  const output = useOutput(id);
  const Icon = volumeIcon(v.percent, v.muted);
  const known = !!v.volume?.available;
  const value = !known ? "–" : v.muted ? t("sound.muted") : `${v.percent}%`;
  const spoken = !known ? t("sound.unavailable") : v.muted ? t("sound.muted") : t("sound.percent", { value: v.percent });
  const muteLabel = `${v.muted ? t("sound.unmute") : t("sound.mute")}, ${spoken}`;
  const mute = v.live ? v.toggleMute : undefined;
  const dim = !v.live && s.dim;
  const tint = v.muted ? tile.fg2 : tile.fg;

  if (size === "1x1") {
    return (
      <LevelTile level={v.level} muted={v.muted} live={v.live} onChange={v.onChange} onCommit={v.onCommit}>
        <Tap
          label={t("sound.volume")}
          hint={v.muted ? t("sound.unmute") : t("sound.mute")}
          adjust={v.live ? { value: spoken, by: (step) => v.onCommit(Math.min(1, Math.max(0, v.level + step))) } : undefined}
          onPress={mute}
          style={[s.center, s.padSides, dim]}
        >
          <Icon size={34} color={tint} />
          <T style={s.value} numberOfLines={1} adjustsFontSizeToFit>
            {value}
          </T>
        </Tap>
      </LevelTile>
    );
  }
  const big = size === "2x2";
  const slider = (
    <Slider
      value={v.level}
      onChange={v.onChange}
      onCommit={v.onCommit}
      onActive={hold}
      height={big ? 52 : 36}
      fill={v.muted ? tile.fg3 : tile.level}
      track={tile.fill}
      disabled={!v.live}
      accessibilityLabel={t("sound.volume")}
      accessibilityValue={spoken}
    />
  );
  if (!big) {
    return (
      <View style={[s.pad, s.middle, dim]}>
        <View style={s.row}>
          <Tap label={muteLabel} onPress={mute} style={s.mute}>
            <Icon size={24} color={tint} />
          </Tap>
          <Tap label={output.name ? t("deck.output.label", { name: output.name }) : t("sound.volume")} hint={t("deck.output.hint")} onPress={output.choose} style={s.output}>
            <T style={[s.sub, s.shrink]} numberOfLines={1}>
              {output.name ?? t("sound.volume")}
            </T>
            <ChevronsUpDown size={14} color={tile.fg2} />
          </Tap>
          <T style={s.value}>{value}</T>
        </View>
        {slider}
      </View>
    );
  }
  return (
    <View style={[s.pad, s.spread, dim]}>
      <View style={s.row}>
        <Icon size={26} color={tint} />
        <Tap label={output.name ? t("deck.output.label", { name: output.name }) : t("sound.volume")} hint={t("deck.output.hint")} onPress={output.choose} style={s.outputBig}>
          <T style={s.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
            {t("sound.volume")}
          </T>
          <View style={s.outputName}>
            <T style={[s.sub, s.shrink]} numberOfLines={1}>
              {output.name ?? t("deck.output.title")}
            </T>
            <ChevronsUpDown size={14} color={tile.fg2} />
          </View>
        </Tap>
        <T style={[s.value, !v.muted && s.valueBig]}>{value}</T>
      </View>
      {slider}
      <Tap label={muteLabel} onPress={mute} style={[s.muteWide, v.muted && s.muteOn]}>
        <VolumeX size={20} color={v.muted ? tile.bg : tile.fg} />
        <T style={[s.title, v.muted && s.muteOnText]}>{v.muted ? t("sound.unmute") : t("sound.mute")}</T>
      </Tap>
    </View>
  );
}

/** The button as the PC describes it: undefined until it has, null when it was deleted there. */
export function useDeckButton(id?: string) {
  const buttons = useTopic("deck.buttons");
  return buttons && (buttons.find((b) => b.id === id) ?? null);
}

/** A short flash when the PC did it, the reason for a moment when it couldn't. */
const DONE_MS = 260;
const FAILED_MS = 3000;
const REASONS = ["notFound", "missing", "noOutput", "blocked", "offline"];
/** A macro still going after this shows that a tap stops it. */
const RUNNING_MS = 300;

function ButtonTile({ button: id, size, height }: Props & { button?: string }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const { call, status } = useLink();
  const button = useDeckButton(id);
  const [result, setResult] = useState<"done" | (string & {}) | null>(null);
  /** A macro has been going for a moment. */
  const [running, setRunning] = useState(false);
  const going = useRef(false);
  /** How far a macro is, filling the tile from the bottom. */
  const filled = useRef(new Animated.Value(0)).current;
  const waitMs = button?.waitMs ?? 0;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const live = status.state === "connected";

  const show = (what: string, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    setResult(what);
    timer.current = setTimeout(() => setResult(null), ms);
  };
  const press = () => {
    if (!id) return;
    // On the press, not on the answer: it should feel like a key.
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    // Pressed again, a macro stops; the first press gets the answer.
    if (going.current) {
      call("deck.press", { id }).catch(() => {});
      return;
    }
    const slow = button?.macro ? setTimeout(() => setRunning(true), RUNNING_MS) : undefined;
    going.current = !!button?.macro;
    // By the clock: its waits are nearly all of the time it takes.
    if (waitMs) Animated.timing(filled, { toValue: 1, duration: waitMs, easing: Easing.linear, useNativeDriver: true }).start();
    call("deck.press", { id })
      .finally(() => {
        clearTimeout(slow);
        going.current = false;
        setRunning(false);
        if (waitMs) Animated.timing(filled, { toValue: 0, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
      })
      .then(() => show("done", DONE_MS))
      .catch((e: Error) => {
        if (e.message === "stopped") return;
        const reason = t(`deck.failed.${REASONS.includes(e.message) ? e.message : "other"}`);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        AccessibilityInfo.announceForAccessibility(reason);
        show(reason, FAILED_MS);
      });
  };

  const failed = result !== null && result !== "done";
  const name = button?.name ?? (button === null ? t("deck.deleted") : "…");
  const color = tile.paint(deckColor(button?.color ?? "white"));
  const Icon = failed ? CircleAlert : running ? Square : DECK_ICON_VIEWS[deckIcon(button?.icon ?? "")];
  const wide = size === "2x1";
  const side = Math.round(height * (size === "2x2" ? 0.36 : wide ? 0.44 : 0.4));
  return (
    <Tap
      label={name}
      hint={running ? t("deck.stopMacro") : undefined}
      onPress={button && live ? press : undefined}
      style={[wide ? s.wideButton : s.center, s.padSides, !(button && live) && s.dim, ((running && !waitMs) || result === "done") && { backgroundColor: color + "40" }]}
    >
      {waitMs > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: color + "59", transform: [{ translateY: filled.interpolate({ inputRange: [0, 1], outputRange: [height, 0] }) }] },
          ]}
        />
      )}
      {button?.icon === "app" && button.image && !failed && !running ? (
        <Image source={{ uri: button.image }} style={{ width: side, height: side }} resizeMode="contain" />
      ) : (
        <Icon size={Math.round(side * 0.85)} color={failed ? tile.accents.stop : color} />
      )}
      <T style={[size === "1x1" ? s.buttonName : s.title, wide ? s.grow : s.textCenter]} numberOfLines={size === "1x1" && !failed ? 1 : 2}>
        {failed ? result : name}
      </T>
    </Tap>
  );
}

const useS = tileStyles((tile) => ({
  fill: { flex: 1 },
  wideButton: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16 },
  buttonName: { ...type.footnote, fontWeight: "600", color: tile.fg },
  dim: { opacity: 0.5 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 4 },
  tight: { gap: 0 },
  clockDate: { ...type.subhead, fontWeight: "500", color: tile.fg2, textAlign: "center" },
  city: { alignSelf: "stretch" },
  cityName: { ...type.footnote, fontWeight: "600", color: tile.fg },
  textCenter: { textAlign: "center" },
  pad: { flex: 1, padding: 12 },
  padSides: { paddingHorizontal: 8 },
  middle: { justifyContent: "center" },
  spread: { justifyContent: "space-between" },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1, minWidth: 0 },
  title: { ...type.subhead, fontWeight: "600", color: tile.fg },
  sub: { ...type.footnote, color: tile.fg2 },
  red: { ...type.footnote, fontWeight: "700", color: tile.accents.stop },
  monthTitle: { height: 24, paddingHorizontal: 4 },
  bigDay: { color: tile.fg, fontWeight: "500", fontVariant: ["tabular-nums"] },
  week: { flexDirection: "row" },
  dayBox: { flex: 1, alignItems: "center", justifyContent: "center" },
  initial: { color: tile.fg2, fontWeight: "600" },
  day: { color: tile.fg, fontVariant: ["tabular-nums"] },
  today: { position: "absolute", backgroundColor: tile.accents.stop },
  todayText: { color: tile.solid, fontWeight: "700" },
  temperature: { color: tile.fg, fontSize: 26, fontWeight: "500", fontVariant: ["tabular-nums"] },
  temperatureBig: { fontSize: 36 },
  hours: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingBottom: 8 },
  hour: { alignItems: "center", gap: 3, minWidth: 34 },
  tiny: { fontSize: 11, color: tile.fg2, fontVariant: ["tabular-nums"] },
  small: { ...type.footnote, fontWeight: "600", color: tile.fg, fontVariant: ["tabular-nums"] },
  day7: { flexDirection: "row", alignItems: "center", gap: 8 },
  dayName: { width: 46 },
  degrees: { width: 30, textAlign: "right", fontVariant: ["tabular-nums"] },
  range: { flex: 1, height: 5, borderRadius: 2.5, backgroundColor: tile.fill },
  rangeFill: { position: "absolute", top: 0, bottom: 0, minWidth: 5, borderRadius: 2.5, backgroundColor: tile.paint(accents.timer) },
  bareNames: { paddingHorizontal: 4 },
  noCover: { borderRadius: 12, backgroundColor: tile.well, alignItems: "center", justifyContent: "center" },
  controls: { flexDirection: "row", justifyContent: "space-between" },
  controlsBig: { justifyContent: "space-evenly", height: 56, paddingBottom: 6 },
  control: { minWidth: 36, height: 44, alignItems: "center", justifyContent: "center" },
  controlBig: { minWidth: 56, height: 50 },
  // The names and the controls: 56 + about 48.
  foot: { position: "absolute", left: 0, right: 0, bottom: 0, height: 112, backgroundColor: "rgba(0,0,0,0.6)" },
  bigSong: { flex: 1, justifyContent: "flex-end" },
  bigIcon: { flex: 1, alignItems: "center", justifyContent: "center" },
  bigNames: { paddingHorizontal: 14, paddingBottom: 4 },
  value: { ...type.headline, color: tile.fg, fontVariant: ["tabular-nums"] },
  valueBig: { fontSize: 30 },
  shrink: { flexShrink: 1 },
  output: { flex: 1, minWidth: 0, minHeight: 40, flexDirection: "row", alignItems: "center", gap: 4 },
  outputBig: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: "center" },
  outputName: { flexDirection: "row", alignItems: "center", gap: 4 },
  mute: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  muteWide: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 44, borderRadius: 14, backgroundColor: tile.fill },
  muteOn: { backgroundColor: tile.fg },
  muteOnText: { color: tile.solid },
}));
