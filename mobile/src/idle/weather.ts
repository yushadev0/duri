/**
 * The weather, for Idle and the Deck: the phone's approximate location, rounded to
 * about 10 km before it leaves the device, sent to Open-Meteo (free, no
 * account, no key). Refreshed every half hour while shown.
 */
import { getLocales } from "expo-localization";
import * as Location from "expo-location";
import { useEffect, useState } from "react";

export interface Weather {
  temperature: number;
  high: number;
  low: number;
  code: number;
  isDay: boolean;
  place: string | null;
  unit: "°C" | "°F";
  at: number;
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

let cache: Weather | null = null;
/** One request for everything that shows the weather. */
let loading: Promise<Weather> | null = null;
/** Everything showing the weather, to try again once location is allowed. */
const wakers = new Set<() => void>();

async function load(): Promise<Weather> {
  const position =
    (await Location.getLastKnownPositionAsync({ maxAge: 60 * 60_000 })) ??
    (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Lowest }));
  // One decimal: about 11 km. Enough for the weather, not enough to find a street.
  const lat = Math.round(position.coords.latitude * 10) / 10;
  const lon = Math.round(position.coords.longitude * 10) / 10;
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min,weather_code` +
    `&timezone=auto&forecast_days=5${fahrenheit ? "&temperature_unit=fahrenheit" : ""}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`weather ${res.status}`);
  const data = await res.json();
  let place: string | null = null;
  try {
    // On the device (Apple's or Google's geocoder), with the rounded point.
    const [g] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon });
    place = g?.city ?? g?.subregion ?? g?.region ?? null;
  } catch {
    // The name is a nicety.
  }
  return {
    temperature: Math.round(data.current.temperature_2m),
    high: Math.round(data.daily.temperature_2m_max[0]),
    low: Math.round(data.daily.temperature_2m_min[0]),
    code: data.current.weather_code,
    isDay: data.current.is_day === 1,
    place,
    unit: fahrenheit ? "°F" : "°C",
    at: Date.now(),
    days: (data.daily.time as string[]).map((date, i) => ({
      date,
      high: Math.round(data.daily.temperature_2m_max[i]),
      low: Math.round(data.daily.temperature_2m_min[i]),
      code: data.daily.weather_code[i],
    })),
  };
}

export function useWeather(enabled: boolean): WeatherState {
  const [state, setState] = useState<WeatherState>(cache ? { kind: "ready", weather: cache } : { kind: "loading" });
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    const run = async () => {
      const perm = await Location.getForegroundPermissionsAsync().catch(() => null);
      if (!live) return;
      if (!perm?.granted) {
        setState({ kind: perm?.canAskAgain === false ? "denied" : "needsPermission" });
        return;
      }
      if (cache && Date.now() - cache.at < REFRESH) {
        setState({ kind: "ready", weather: cache });
        timer = setTimeout(run, REFRESH - (Date.now() - cache.at));
        return;
      }
      try {
        loading ??= load().finally(() => (loading = null));
        cache = await loading;
        if (live) setState({ kind: "ready", weather: cache });
        timer = setTimeout(run, REFRESH);
      } catch {
        if (live) setState(cache ? { kind: "ready", weather: cache } : { kind: "error" });
        timer = setTimeout(run, RETRY);
      }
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
  }, [enabled]);
  return enabled ? state : { kind: "off" };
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
