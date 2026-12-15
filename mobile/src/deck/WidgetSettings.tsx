/**
 * What is on the back of a widget: the clock's look and city, the weather's
 * city, the disk's drive. White on black in both appearances, like the tile
 * it is the back of. Changes apply at once; the card turns back with Done.
 */
import * as Haptics from "expo-haptics";
import { Check, Search } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { language } from "@/i18n";
import { askForLocation } from "@/idle/weather";
import { useLink } from "@/link/LinkProvider";
import { useTopic } from "@/link/topics";
import { accents, island, type } from "@/theme";
import { bytes } from "./format";
import type { Item } from "./grid";
import { orderDrives, readCities, type City, type FoundCity, type Options } from "./options";
import { setOptions } from "./store";

const SEARCH_AFTER = 300;

/** Larger than on a tile: the card has the room, and scrolls. */
const SCALE = 1.5;

function Choice({ title, detail, on, onPress }: { title: string; detail?: string; on: boolean; onPress(): void }) {
  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }}
      accessibilityRole="radio"
      accessibilityLabel={detail ? `${title}, ${detail}` : title}
      accessibilityState={{ checked: on }}
      style={({ pressed }) => [s.choice, pressed && s.pressed]}
    >
      <View style={s.grow}>
        <Text style={s.title} maxFontSizeMultiplier={SCALE}>
          {title}
        </Text>
        {!!detail && (
          <Text style={s.sub} maxFontSizeMultiplier={SCALE}>
            {detail}
          </Text>
        )}
      </View>
      {on && <Check size={20} strokeWidth={2.5} color={accents.go} />}
    </Pressable>
  );
}

const Note = ({ children }: { children: ReactNode }) => (
  <Text style={[s.sub, s.note]} maxFontSizeMultiplier={SCALE}>
    {children}
  </Text>
);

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

/** Here or a city. `children` is what else the widget has, out of the way while searching. */
function CityChoice({ here, city, onChange, children }: { here: string; city?: City; onChange(city?: City): void; children?: ReactNode }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const { typed, loading, cities } = useCitySearch(query);
  return (
    <>
      {!typed && children}
      <View style={s.search}>
        <Search size={18} color={island.fg2} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t("deck.options.search")}
          placeholderTextColor={island.fg2}
          accessibilityLabel={t("deck.options.search")}
          style={s.input}
          maxFontSizeMultiplier={SCALE}
          autoCorrect={false}
          autoCapitalize="words"
          keyboardAppearance="dark"
          returnKeyType="search"
          clearButtonMode="while-editing"
        />
      </View>
      <ScrollView style={s.fill} keyboardShouldPersistTaps="handled" indicatorStyle="white">
        {!typed ? (
          <>
            <Choice title={here} on={!city} onPress={() => onChange(undefined)} />
            {city && <Choice title={city.name} on onPress={() => {}} />}
          </>
        ) : loading ? (
          <ActivityIndicator color={island.fg} style={s.note} />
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
      </ScrollView>
    </>
  );
}

const LOOKS = ["auto", "digital", "analog"] as const;

function Looks({ value, onChange }: { value: Options["look"]; onChange(v: Options["look"]): void }) {
  const { t } = useTranslation();
  return (
    <View style={s.segments} accessibilityRole="radiogroup" accessibilityLabel={t("deck.options.look")}>
      {LOOKS.map((look) => {
        const on = look === (value ?? "auto");
        return (
          <Pressable
            key={look}
            onPress={() => {
              if (on) return;
              Haptics.selectionAsync().catch(() => {});
              onChange(look === "auto" ? undefined : look);
            }}
            accessibilityRole="radio"
            accessibilityLabel={t(`deck.options.${look}`)}
            accessibilityState={{ checked: on }}
            style={[s.segment, on && s.segmentOn]}
          >
            <Text style={[s.segmentText, on && s.segmentTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.2}>
              {t(`deck.options.${look}`)}
            </Text>
          </Pressable>
        );
      })}
    </View>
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
    <ScrollView style={s.fill} indicatorStyle="white">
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
    </ScrollView>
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
        />
      );
    case "disk":
      return <Drives drive={options.drive} onChange={(drive) => change({ drive })} />;
    default:
      return null;
  }
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  grow: { flex: 1, gap: 1 },
  pressed: { opacity: 0.6 },
  choice: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 18, paddingVertical: 8 },
  title: { ...type.body, color: island.fg },
  sub: { ...type.footnote, color: island.fg2 },
  note: { marginHorizontal: 18, marginVertical: 10 },
  search: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, marginHorizontal: 14, marginBottom: 6, paddingHorizontal: 12, borderRadius: 12, backgroundColor: island.fill },
  input: { flex: 1, ...type.body, color: island.fg, paddingVertical: 8 },
  segments: { flexDirection: "row", marginHorizontal: 14, marginBottom: 10, padding: 2, borderRadius: 12, backgroundColor: island.fill },
  segment: { flex: 1, minHeight: 40, paddingHorizontal: 6, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: island.fg },
  segmentText: { ...type.subhead, fontWeight: "500", color: island.fg },
  segmentTextOn: { color: island.bg, fontWeight: "600" },
});
