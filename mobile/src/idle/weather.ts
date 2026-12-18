/**
 * The weather, for Idle and the Deck, from Open-Meteo (free, no account, no
 * key): for a city picked on the widget, or here, the phone's approximate
 * location rounded to about 10 km before it leaves the device. Refreshed
 * every half hour while shown.
 */
import { getLocales } from "expo-localization";
import * as Location from "expo-location";
import { useEffect, useRef, useState } from "react";

export interface Weather {
  temperature: number;
  high: number;
  low: number;
  code: number;
  isDay: boolean;
  place: string | null;
  unit: "°C" | "°F";
  at: number;
  /** From this hour on; `hour` is YYYY-MM-DDTHH:MM there. */
  hours: { hour: string; temperature: number; code: number; isDay: boolean }[];
  /** Today and the next days; `date` is YYYY-MM-DD there. */
  days: { date: string; high: number; low: number; code: number }[];
}

const REFRESH = 30 * 60_000;
/** A failed try comes back sooner. */
const RETRY = 5 * 60_000;

const fahrenheit = getLocales()[0]?.temperatureUnit === "fahrenheit";

export type WeatherState = { kind: "off" } | { kind: "needsPermission" } | { kind: "denied" } | { kind: "loading" } | { kind: "error" } | { kind: "ready"; weather: Weather };

/** Asks for location only when the person turns the widget on. */
export async function askForLocation(): Promise<boolean> {
  const r = await Location.requestForegroundPermissionsAsync();
  if (r.granted) wakers.forEach((wake) => wake());
  return r.granted;
}

export interface Place {
  name: string;
  latitude: number;
  longitude: number;
}

/** By place; here is "". */
const cache = new Map<string, Weather>();
/** One request for everything that shows one place. */
const loading = new Map<string, Promise<Weather>>();
/** Everything showing the weather, to try again once location is allowed. */
const wakers = new Set<() => void>();

async function here() {
  const position =
    (await Location.getLastKnownPositionAsync({ maxAge: 60 * 60_000 })) ??
    (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Lowest }));
  // One decimal: about 11 km. Enough for the weather, not enough to find a street.
  const lat = Math.round(position.coords.latitude * 10) / 10;
  const lon = Math.round(position.coords.longitude * 10) / 10;
  let name: string | null = null;
  try {
    // The phone's own geocoder (Apple's or Google's service), with the rounded point.
    const [g] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon });
    name = g?.city ?? g?.subregion ?? g?.region ?? null;
  } catch {
    // The name is a nicety.
  }
  return { name, latitude: lat, longitude: lon };
}

async function load(city?: Place): Promise<Weather> {
  const { name, latitude, longitude } = city ?? (await here());
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
    `&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,weather_code,is_day&forecast_hours=12&daily=temperature_2m_max,temperature_2m_min,weather_code` +
    `&timezone=auto&forecast_days=7${fahrenheit ? "&temperature_unit=fahrenheit" : ""}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`weather ${res.status}`);
  const data = await res.json();
  return {
    temperature: Math.round(data.current.temperature_2m),
    high: Math.round(data.daily.temperature_2m_max[0]),
    low: Math.round(data.daily.temperature_2m_min[0]),
    code: data.current.weather_code,
    isDay: data.current.is_day === 1,
    place: name,
    unit: fahrenheit ? "°F" : "°C",
    at: Date.now(),
    hours: (data.hourly.time as string[]).map((hour, i) => ({
      hour,
      temperature: Math.round(data.hourly.temperature_2m[i]),
      code: data.hourly.weather_code[i],
      isDay: data.hourly.is_day[i] === 1,
    })),
    days: (data.daily.time as string[]).map((date, i) => ({
      date,
      high: Math.round(data.daily.temperature_2m_max[i]),
      low: Math.round(data.daily.temperature_2m_min[i]),
      code: data.daily.weather_code[i],
    })),
  };
}

/** The weather for a place, or here without one (which needs the location permission). */
export function useWeather(enabled: boolean, city?: Place): WeatherState {
  const key = city ? `${city.latitude},${city.longitude}` : "";
  const known = cache.get(key);
  const [state, setState] = useState<{ key: string; value: WeatherState } | null>(null);
  const place = useRef(city);
  place.current = city;
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const show = (value: WeatherState) => live && setState({ key, value });
    const run = async () => {
      if (!key) {
        const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
        if (!live) return;
        if (!perm?.granted) return show({ kind: perm?.canAskAgain === false ? "denied" : "needsPermission" });
      }
      const had = cache.get(key);
      if (had && Date.now() - had.at < REFRESH) {
        show({ kind: "ready", weather: had });
        timer = setTimeout(run, REFRESH - (Date.now() - had.at));
        return;
      }
      let next = REFRESH;
      try {
        let request = loading.get(key);
        if (!request) {
          request = load(place.current).finally(() => loading.delete(key));
          loading.set(key, request);
        }
        const weather = await request;
        cache.set(key, weather);
        show({ kind: "ready", weather });
      } catch {
        show(had ? { kind: "ready", weather: had } : { kind: "error" });
        next = RETRY;
      }
      if (live) timer = setTimeout(run, next);
    };
    run();
    const wake = () => {
      clearTimeout(timer);
      run();
    };
    wakers.add(wake);
    return () => {
      live = false;
      wakers.delete(wake);
      clearTimeout(timer);
    };
  }, [enabled, key]);
  if (!enabled) return { kind: "off" };
  // Not the last place's while another one loads.
  return state?.key === key ? state.value : known ? { kind: "ready", weather: known } : { kind: "loading" };
}

/** WMO weather codes (Open-Meteo) to a condition, for the icon and the label. */
export type Condition = "clear" | "partly" | "cloudy" | "fog" | "drizzle" | "rain" | "snow" | "storm";

export function condition(code: number): Condition {
  if (code === 0) return "clear";
  if (code <= 2) return "partly";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  return "cloudy";
}
