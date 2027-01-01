/**
 * What is on the back of a widget: the clock's look and city, the weather's
 * city, the music's player, the disk's drive, the mixer's app, and for the volume, the PC's output. In the tile's own
 * colours. Changes apply at once; the card turns back with Done.
 */
import * as Haptics from "expo-haptics";
import { Search } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Linking, Platform, Pressable, Switch, Text, TextInput, View } from "react-native";
import { FilesCard } from "@/files/FilesCard";
import { language } from "@/i18n";
import { PlayerChoices } from "@/components/Players";
import { askForLocation } from "@/idle/weather";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { tileStyles, type, useTile } from "@/theme";
import { bytes, splitOutput } from "./format";
import { CardList } from "./CardList";
import { Choice, Note, SCALE } from "./Choice";
import type { Item } from "./grid";
import { AGENT_APPS } from "./agents";
import { appName } from "./fps";
import { AppIcon, useAppName, useWanted } from "./mixer";
import { orderApps, orderDrives, readCities, type City, type FoundCity, type Options } from "./options";
import { isJoined, setOptions } from "./store";

const SEARCH_AFTER = 300;

/** Cities by name, from Open-Meteo: only what is typed here is sent. */
function useCitySearch(query: string) {
  const [found, setFound] = useState<{ query: string; cities: FoundCity[] | null } | null>(null);
  const name = query.trim();
  useEffect(() => {
    if (name.length < 2) return;
    const stop = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=8&format=json&language=${language}`, { signal: stop.signal });
        if (!res.ok) throw new Error(`cities ${res.status}`);
        const cities = readCities(await res.json());
        if (!stop.signal.aborted) setFound({ query: name, cities });
      } catch {
        if (!stop.signal.aborted) setFound({ query: name, cities: null });
      }
    }, SEARCH_AFTER);
    return () => {
      clearTimeout(timer);
      stop.abort();
    };
  }, [name]);
  return { typed: name.length >= 2, loading: found?.query !== name, cities: found?.cities ?? null };
}

/** Open-Meteo's licence asks for a link where its data shows; a tile has no room for one, its back does. */
function WeatherCredit() {
  const s = useS();
  const { t } = useTranslation();
  return (
    <Pressable onPress={() => void Linking.openURL("https://open-meteo.com/").catch(() => {})} accessibilityRole="link" accessibilityLabel={t("pc.weatherBy")} style={({ pressed }) => [s.credit, pressed && s.pressed]}>
      <Text style={s.creditText} maxFontSizeMultiplier={SCALE}>
        {t("pc.weatherBy")}
      </Text>
    </Pressable>
  );
}

/** Here or a city. `children` is what else the widget has, out of the way while searching. */
function CityChoice({ here, city, onChange, children, credit }: { here: string; city?: City; onChange(city?: City): void; children?: ReactNode; credit?: ReactNode }) {
  const s = useS();
  const tile = useTile();
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const { typed, loading, cities } = useCitySearch(query);
  return (
    <>
      {!typed && children}
      <View style={s.search}>
        <Search size={18} color={tile.fg2} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t("deck.options.search")}
          placeholderTextColor={tile.fg2}
          accessibilityLabel={t("deck.options.search")}
          style={s.input}
          maxFontSizeMultiplier={SCALE}
          autoCorrect={false}
          autoCapitalize="words"
          keyboardAppearance={tile.dark ? "dark" : "light"}
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
      </View>
      {/* Other contents start from the top again. */}
      <CardList key={typed ? query : ""}>
        {!typed ? (
          <>
            <Choice title={here} on={!city} onPress={() => onChange(undefined)} />
            {city && <Choice title={city.name} on onPress={() => {}} />}
            {credit}
          </>
        ) : loading ? (
          <ActivityIndicator color={tile.fg} style={s.note} />
        ) : !cities ? (
          <Note>{t("deck.options.searchError")}</Note>
        ) : !cities.length ? (
          <Note>{t("deck.options.noCity")}</Note>
        ) : (
          cities.map((c) => (
            <Choice
              key={`${c.latitude},${c.longitude}`}
              title={c.name}
              detail={c.region}
              on={city?.latitude === c.latitude && city.longitude === c.longitude}
              onPress={() => {
                onChange({ name: c.name, latitude: c.latitude, longitude: c.longitude, zone: c.zone });
                setQuery("");
              }}
            />
          ))
        )}
      </CardList>
    </>
  );
}

const LOOKS = ["auto", "digital", "analog"] as const;

/** A segmented control in the tile's colours. */
function Choices<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange(v: T): void }) {
  const s = useS();
  return (
    <View style={s.segments} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => {
              if (on) return;
              Haptics.selectionAsync().catch(() => {});
              onChange(o.value);
            }}
            accessibilityRole="radio"
            accessibilityLabel={o.label}
            accessibilityState={{ checked: on }}
            style={[s.segment, on && s.segmentOn]}
          >
            <Text style={[s.segmentText, on && s.segmentTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.2}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Looks({ value, onChange }: { value: Options["look"]; onChange(v: Options["look"]): void }) {
  const { t } = useTranslation();
  return (
    <Choices
      label={t("deck.options.look")}
      value={value ?? "auto"}
      options={LOOKS.map((look) => ({ value: look, label: t(`deck.options.${look}`) }))}
      onChange={(look) => onChange(look === "auto" ? undefined : look)}
    />
  );
}

function Toggle({ title, value, onChange }: { title: string; value: boolean; onChange(on: boolean): void }) {
  const s = useS();
  const tile = useTile();
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityLabel={title} accessibilityState={{ checked: value }} style={s.choice}>
      <Text style={[s.title, s.grow]} maxFontSizeMultiplier={SCALE}>
        {title}
      </Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: tile.accents.go }} thumbColor={Platform.OS === "android" && value ? "#ffffff" : undefined} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden />
    </Pressable>
  );
}

function Drives({ drive, onChange }: { drive?: string; onChange(drive?: string): void }) {
  const { t } = useTranslation();
  const { want } = useLink();
  useEffect(() => want("system.stats"), [want]);
  const stats = useTopic("system.stats");
  const drives = orderDrives(stats?.drives ?? [], drive).sort((a, b) => a.name.localeCompare(b.name));
  // Until one is chosen, the first one a tile shows is the one in use.
  const used = drive ?? orderDrives(stats?.drives ?? [])[0]?.name;
  return (
    <CardList>
      {drives.map(({ name, drive: d }) => (
        <Choice
          key={name}
          title={name}
          detail={d ? t("deck.options.driveDetail", { free: bytes(d.free, language), total: bytes(d.total, language) }) : stats ? t("deck.options.driveGone") : undefined}
          on={name === used}
          onPress={() => onChange(name)}
        />
      ))}
      <Note>{t(stats ? "deck.options.driveHint" : "deck.options.drivesOffline")}</Note>
    </CardList>
  );
}

/** The PC's outputs. Choosing one changes it on the PC, as in Windows' own settings. */
function Outputs() {
  const { t } = useTranslation();
  const { call } = useLink();
  const outputs = useWanted("audio.outputs");
  return (
    <CardList>
      {outputs?.map((o) => {
        const { name, device } = splitOutput(o.name);
        return <Choice key={o.id} title={name} detail={device} on={o.current} onPress={() => void call("audio.setOutput", { id: o.id }).catch(() => {})} />;
      })}
      <Note>{t(!outputs ? "deck.output.offline" : outputs.length ? "deck.output.note" : "sound.unavailable")}</Note>
    </CardList>
  );
}

/** The programs drawing on the PC now, and the one chosen even while it is closed. */
function Games({ game, onChange }: { game?: string; onChange(game?: string): void }) {
  const { t } = useTranslation();
  const fps = useWanted("system.fps");
  const names = (fps?.apps ?? []).map((a) => a.name);
  const all = game && !names.some((n) => n.toLowerCase() === game.toLowerCase()) ? [game, ...names] : names;
  return (
    <CardList>
      <Choice title={t("deck.options.auto")} detail={t("deck.fps.auto")} on={!game} onPress={() => onChange(undefined)} />
      {all.map((n) => {
        const now = fps?.apps.find((a) => a.name === n);
        return <Choice key={n} title={appName(n)} detail={now ? t("deck.fps.now", { fps: now.fps }) : t("deck.fps.closed")} on={n.toLowerCase() === game?.toLowerCase()} onPress={() => onChange(n)} />;
      })}
      <Note>{t("deck.fps.note")}</Note>
    </CardList>
  );
}

function Apps({ app, onChange }: { app: Options["app"]; onChange(app: Options["app"]): void }) {
  const { t } = useTranslation();
  const nameOf = useAppName();
  const apps = useWanted("audio.apps");
  return (
    <CardList>
      <Choice title={t("deck.options.auto")} detail={t("deck.mixer.auto")} on={!app} onPress={() => onChange(undefined)} />
      {orderApps(apps ?? [], app).map((a) => (
        <Choice
          key={a.id}
          leading={<AppIcon id={a.id} size={28} />}
          title={nameOf(a)}
          detail={a.app ? undefined : t("deck.mixer.closed")}
          on={a.id === app?.id}
          onPress={() => onChange({ id: a.id, name: a.name })}
        />
      ))}
      <Note>{t("deck.mixer.note")}</Note>
    </CardList>
  );
}

export function WidgetSettings({ item }: { item: Item }) {
  const { t } = useTranslation();
  const options = item.options ?? {};
  const change = (patch: Options) => setOptions(item.id, { ...options, ...patch });
  switch (item.kind) {
    case "clock":
      return (
        <CityChoice here={t("deck.options.timeHere")} city={options.city} onChange={(city) => change({ city })}>
          <Looks value={options.look} onChange={(look) => change({ look })} />
          <Toggle title={t("deck.options.seconds")} value={options.seconds ?? item.size === "2x2"} onChange={(seconds) => change({ seconds })} />
        </CityChoice>
      );
    case "weather":
      return (
        <CityChoice
          here={t("deck.options.myLocation")}
          city={options.city}
          onChange={(city) => {
            change({ city });
            if (!city) askForLocation().catch(() => {});
          }}
          credit={<WeatherCredit />}
        >
          <Choices
            label={t("deck.options.forecast")}
            value={options.days ?? 3}
            options={[
              { value: 3, label: t("deck.options.days3") },
              { value: 7, label: t("deck.options.days7") },
            ]}
            onChange={(days) => change({ days })}
          />
        </CityChoice>
      );
    case "lyrics":
      return (
        <CardList>
          <Note>{t("deck.options.background")}</Note>
          <Choices
            label={t("deck.options.background")}
            value={options.background ?? "cover"}
            options={[
              { value: "cover", label: t("deck.options.backgroundCover") },
              { value: "theme", label: t("deck.options.backgroundTheme") },
            ]}
            onChange={(to) => change({ background: to === "theme" ? "theme" : undefined })}
          />
          <Toggle title={t("deck.options.join")} value={options.join !== false} onChange={(on) => change({ join: on ? undefined : false })} />
          {isJoined(item.id) && <Toggle title={t("deck.options.hideCover")} value={options.cover === false} onChange={(hide) => change({ cover: hide ? false : undefined })} />}
          <Note>{t("deck.options.joinHint")}</Note>
        </CardList>
      );
    case "music":
      return (
        <CardList>
          <PlayerChoices />
        </CardList>
      );
    case "system":
      return (
        <CardList>
          <Toggle title={t("deck.options.showTemps")} value={options.temps === true} onChange={(on) => change({ temps: on ? true : undefined })} />
          <Note>{t("deck.options.tempsHint")}</Note>
        </CardList>
      );
    case "temp":
      return (
        <CardList>
          <Toggle title={t("deck.options.showCores")} value={options.cores !== false} onChange={(on) => change({ cores: on ? undefined : false })} />
          <Note>{t("deck.options.tempsHint")}</Note>
        </CardList>
      );
    case "fps":
      return <Games game={options.game} onChange={(game) => change({ game })} />;
    case "disk":
      return <Drives drive={options.drive} onChange={(drive) => change({ drive })} />;
    case "volume":
      return <Outputs />;
    case "mixer":
      return <Apps app={options.app} onChange={(app) => change({ app })} />;
    case "files":
      return <FilesCard />;
    case "agents":
      return (
        <CardList>
          <Choices
            label={t("deck.options.agentsShow")}
            value={options.agent ?? "all"}
            options={[
              { value: "all", label: t("deck.options.agentsAll") },
              { value: "claude", label: "Claude" },
              { value: "codex", label: AGENT_APPS.codex },
              { value: "gemini", label: "Gemini" },
            ]}
            onChange={(to) => change({ agent: to === "all" ? undefined : to })}
          />
          <Note>{t("deck.options.agentsHint")}</Note>
        </CardList>
      );
    default:
      return null;
  }
}

const useS = tileStyles((tile) => ({
  grow: { flex: 1, gap: 1 },
  pressed: { opacity: 0.6 },
  choice: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingVertical: 8 },
  title: { ...type.body, color: tile.fg },
  sub: { ...type.footnote, color: tile.fg2 },
  note: { marginHorizontal: 18, marginVertical: 10 },
  credit: { minHeight: 44, justifyContent: "center", paddingHorizontal: 18 },
  creditText: { ...type.footnote, color: tile.fg2, textDecorationLine: "underline" },
  search: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 14, marginBottom: 6, paddingHorizontal: 12, borderRadius: 12, backgroundColor: tile.fill },
  input: { flex: 1, ...type.body, color: tile.fg, paddingVertical: 8 },
  segments: { flexDirection: "row", marginHorizontal: 14, marginBottom: 10, padding: 2, borderRadius: 12, backgroundColor: tile.fill },
  segment: { flex: 1, minHeight: 40, paddingHorizontal: 6, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: tile.fg },
  segmentText: { ...type.subhead, fontWeight: "500", color: tile.fg },
  segmentTextOn: { color: tile.solid, fontWeight: "600" },
}));
