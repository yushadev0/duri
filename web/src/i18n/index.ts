import i18n from "i18next";
import { initReactI18next, useTranslation } from "react-i18next";
import en from "./en.json";
import tr from "./tr.json";

/** The app's setup (src/i18n/ in the repo's root): one JSON file per language, both with the same keys. */
export type Content = typeof en;
const CONTENT: Record<Lang, Content> = { en, tr };
export type Lang = "en" | "tr";
/** The language the pages are written in as HTML (tools/prerender.mjs). */
export const WRITTEN: Lang = "en";
const KEY = "duri.lang";

/** `?lang=tr` in the address, then the last choice, then the browser's language. index.html asks the same before the first paint. */
export function resolveLanguage(): Lang {
  const asked = new URLSearchParams(location.search).get("lang");
  let chosen: string | null = null;
  try {
    chosen = localStorage.getItem(KEY);
  } catch {
    // Storage can be blocked; the browser's language is left.
  }
  return (asked ?? chosen ?? navigator.language).toLowerCase().startsWith("tr") ? "tr" : "en";
}

i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, tr: { translation: tr } },
  lng: import.meta.env.SSR ? WRITTEN : resolveLanguage(),
  fallbackLng: "en",
  interpolation: { escapeValue: false },
});

export function setLanguage(lang: Lang) {
  try {
    localStorage.setItem(KEY, lang);
  } catch {
    // Then it lasts until the page is closed.
  }
  // An old `?lang=` would win over the choice on the next visit.
  if (new URLSearchParams(location.search).has("lang")) history.replaceState(null, "", location.pathname + location.hash);
  void i18n.changeLanguage(lang);
}

/** Every text in the current language; the component follows when it changes. */
export function useContent(): Content {
  return CONTENT[useTranslation().i18n.language as Lang];
}

export default i18n;
