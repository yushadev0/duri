/**
 * What a Deck button, or a step of its macro, does: the kinds there are and
 * the fields each needs. Mirrors `Action` in src-tauri/src/remote/deck.rs.
 */
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { DeckColor, DeckIcon } from "../../packages/protocol/src/deck";
import { acceleratorKeys } from "../lib/shortcuts";
import { Row } from "./controls";
import { joinKeys, KEY_GROUPS, keysFromEvent, MODIFIERS, splitKeys } from "./deckKeys";
import styles from "./Settings.module.css";

const MOUSE = ["left", "right", "middle", "double", "back", "forward", "scrollUp", "scrollDown"] as const;
const MEDIA = ["playPause", "next", "previous", "stop", "mute", "volumeDown", "volumeUp"] as const;

export type Step =
  | { kind: "app"; id: string; name: string }
  | { kind: "url"; url: string }
  | { kind: "file"; path: string }
  | { kind: "keys"; keys: string }
  | { kind: "text"; text: string }
  | { kind: "mouse"; input: (typeof MOUSE)[number] }
  | { kind: "media"; key: (typeof MEDIA)[number] }
  | { kind: "volume"; level: number }
  | { kind: "output"; id: string; name: string }
  | { kind: "wait"; ms: number };
export type Action = Step | { kind: "macro"; steps: Step[] };
type Kind = Action["kind"];
/** Waiting alone does nothing, so only a macro has it. */
export type ButtonKind = Exclude<Kind, "wait">;

const SHARED = ["app", "url", "file", "keys", "text", "mouse", "media", "volume", "output"] as const;
export const BUTTON_KINDS: ButtonKind[] = [...SHARED, "macro"];
export const STEP_KINDS: Step["kind"][] = [...SHARED, "wait"];

export const EMPTY: { [K in Kind]: Extract<Action, { kind: K }> } = {
  app: { kind: "app", id: "", name: "" },
  url: { kind: "url", url: "" },
  file: { kind: "file", path: "" },
  keys: { kind: "keys", keys: "" },
  text: { kind: "text", text: "" },
  mouse: { kind: "mouse", input: "left" },
  media: { kind: "media", key: "playPause" },
  volume: { kind: "volume", level: 50 },
  output: { kind: "output", id: "", name: "" },
  wait: { kind: "wait", ms: 1000 },
  macro: { kind: "macro", steps: [] },
};

/** What a new button of each kind looks like until the person picks. */
export const LOOKS: Record<ButtonKind, { icon: DeckIcon; color: DeckColor }> = {
  app: { icon: "AppWindow", color: "blue" },
  url: { icon: "Globe", color: "cyan" },
  file: { icon: "Folder", color: "yellow" },
  keys: { icon: "Keyboard", color: "purple" },
  text: { icon: "Type", color: "mint" },
  mouse: { icon: "Mouse", color: "white" },
  media: { icon: "Play", color: "red" },
  volume: { icon: "Volume2", color: "orange" },
  output: { icon: "Headphones", color: "indigo" },
  macro: { icon: "Zap", color: "yellow" },
};
const MEDIA_ICONS: Record<(typeof MEDIA)[number], DeckIcon> = {
  playPause: "Play",
  next: "SkipForward",
  previous: "SkipBack",
  stop: "Square",
  mute: "VolumeX",
  volumeDown: "Volume1",
  volumeUp: "Volume2",
};

const fileName = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

export function complete(a: Action): boolean {
  switch (a.kind) {
    case "app":
    case "output":
      return !!a.id;
    case "url":
      return !!a.url.trim() && !/\s/.test(a.url.trim());
    case "file":
      return !!a.path.trim();
    case "keys":
      return !!a.keys;
    case "text":
      return !!a.text;
    case "macro":
      return a.steps.length > 0 && a.steps.every(complete);
    default:
      return true;
  }
}

/** What it does, in a line: "Open a website · github.com". */
export function useActionSummary() {
  const { t, i18n } = useTranslation();
  const detail = (a: Action) => {
    switch (a.kind) {
      case "app":
      case "output":
        return a.name;
      case "url":
        return a.url;
      case "file":
        return a.path;
      case "keys":
        return a.keys && acceleratorKeys(a.keys).join("+");
      case "text":
        return a.text.split("\n")[0].slice(0, 60);
      case "mouse":
        return t(`settings.deck.mouse.${a.input}`);
      case "media":
        return t(`settings.deck.media.${a.key}`);
      case "volume":
        return t("settings.deck.percent", { level: a.level });
      case "wait":
        return t("settings.deck.seconds", { seconds: (a.ms / 1000).toLocaleString(i18n.language) });
      case "macro":
        return t("settings.deck.steps", { count: a.steps.length });
    }
  };
  return (a: Action) => [t(`settings.deck.kinds.${a.kind}`), detail(a)].filter(Boolean).join(" · ");
}

/** What a button could be called and look like, going by what was picked. */
export interface About {
  name?: string;
  icon?: DeckIcon;
  target?: { appId: string } | { path: string };
}

interface App {
  id: string;
  name: string;
}

function AppPicker({ onPick }: { onPick: (app: App) => void }) {
  const { t } = useTranslation();
  const [apps, setApps] = useState<App[] | null>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    invoke<App[]>("deck_apps").then(setApps).catch(() => setApps([]));
  }, []);
  const words = query.trim().toLocaleLowerCase();
  const found = apps?.filter((a) => a.name.toLocaleLowerCase().includes(words)) ?? [];
  return (
    <>
      <Row title={t("settings.deck.app")} hint={t("settings.deck.appHint")}>
        <input
          type="search"
          className={styles.input}
          value={query}
          autoFocus
          spellCheck={false}
          placeholder={t("settings.deck.appSearch")}
          aria-label={t("settings.deck.appSearch")}
          onChange={(e) => setQuery(e.target.value)}
        />
      </Row>
      <div className={`${styles.places} ${styles.deckApps}`}>
        {apps === null && <span className={styles.rowHint}>{t("settings.deck.appLoading")}</span>}
        {apps !== null && !found.length && <span className={styles.rowHint}>{t("settings.deck.appNone")}</span>}
        {found.map((a) => (
          <button key={a.id} type="button" className={styles.place} onClick={() => onPick(a)}>
            {a.name}
          </button>
        ))}
      </div>
    </>
  );
}

function KeysField({ value, onChange }: { value: string; onChange: (keys: string) => void }) {
  const { t } = useTranslation();
  const [recording, setRecording] = useState(false);
  const { modifiers, key } = splitKeys(value);
  return (
    <>
      <Row title={t("settings.deck.keys")} hint={t("settings.deck.keysHint")}>
        <button
          type="button"
          className={styles.shortcut}
          data-recording={recording}
          aria-label={`${t("settings.deck.keys")}: ${value ? acceleratorKeys(value).join(" ") : t("settings.deck.keysRecord")}`}
          onClick={() => setRecording(true)}
          onBlur={() => setRecording(false)}
          onKeyDown={(e) => {
            if (!recording) return;
            e.preventDefault();
            const keys = keysFromEvent(e);
            if (!keys) return;
            onChange(keys);
            setRecording(false);
          }}
        >
          {recording || !value ? (
            <span className={styles.shortcutHint}>{t(recording ? "settings.shortcutRecord" : "settings.deck.keysRecord")}</span>
          ) : (
            acceleratorKeys(value).map((k) => (
              <kbd key={k} className={styles.key}>
                {k}
              </kbd>
            ))
          )}
        </button>
      </Row>
      {/* By hand too: Windows keeps Win+D and the like for itself, so they can't be recorded. */}
      <Row title={t("settings.deck.keysPick")}>
        <div className={styles.deckMods} role="group" aria-label={t("settings.deck.keysModifiers")}>
          {MODIFIERS.map((m) => (
            <button
              key={m}
              type="button"
              className={styles.deckMod}
              aria-pressed={modifiers.includes(m)}
              onClick={() => onChange(joinKeys(modifiers.includes(m) ? modifiers.filter((x) => x !== m) : [...modifiers, m], key))}
            >
              {m === "Super" ? "Win" : m}
            </button>
          ))}
        </div>
        <select className={styles.select} value={key} aria-label={t("settings.deck.keysKey")} onChange={(e) => onChange(joinKeys(modifiers, e.target.value))}>
          <option value="">{t("settings.deck.keysNone")}</option>
          {KEY_GROUPS.map((g) => (
            <optgroup key={g.id} label={t(`settings.deck.keyGroups.${g.id}`)}>
              {g.keys.map((k) => (
                <option key={k} value={k}>
                  {acceleratorKeys(k)[0]}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </Row>
    </>
  );
}

/** A number that can be cleared and retyped; kept within its limits. */
function NumberField({
  value,
  min,
  max,
  step,
  unit,
  label,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  label: string;
  onChange: (n: number) => void;
}) {
  const [text, setText] = useState(String(value));
  return (
    <span className={styles.deckNumber}>
      <input
        type="number"
        className={styles.input}
        value={text}
        min={min}
        max={max}
        step={step}
        aria-label={label}
        onChange={(e) => {
          setText(e.target.value);
          const n = e.target.valueAsNumber;
          if (n >= min && n <= max) onChange(n);
        }}
        onBlur={(e) => {
          const n = e.target.valueAsNumber;
          const kept = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : value;
          setText(String(kept));
          if (kept !== value) onChange(kept);
        }}
      />
      <span className={styles.rowHint}>{unit}</span>
    </span>
  );
}

function OutputField({ value, onChange }: { value: App; onChange: (output: App) => void }) {
  const { t } = useTranslation();
  const [outputs, setOutputs] = useState<App[]>([]);
  useEffect(() => {
    invoke<App[]>("deck_outputs").then(setOutputs).catch(() => {});
  }, []);
  // The one picked stays on the list while it is unplugged.
  const all = !value.id || outputs.some((o) => o.id === value.id) ? outputs : [value, ...outputs];
  return (
    <Row title={t("settings.deck.output")} hint={t("settings.deck.outputHint")}>
      <select
        className={styles.select}
        value={value.id}
        aria-label={t("settings.deck.output")}
        onChange={(e) => {
          const picked = all.find((o) => o.id === e.target.value);
          if (picked) onChange(picked);
        }}
      >
        {!value.id && <option value="">{t("settings.deck.choose")}</option>}
        {all.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </Row>
  );
}

export function ActionFields({ action, onChange }: { action: Step; onChange: (action: Step, about?: About) => void }) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(action.kind === "app" && !action.id);

  const pickFile = async (folder: boolean) => {
    const path = await invoke<string | null>("deck_pick", { folder }).catch(() => null);
    if (path) onChange({ kind: "file", path }, { name: folder ? fileName(path) : fileName(path).replace(/\.[^.]+$/, ""), target: { path } });
  };

  return (
    <>
      {action.kind === "app" &&
        (picking ? (
          <AppPicker
            onPick={(a) => {
              setPicking(false);
              onChange({ kind: "app", id: a.id, name: a.name }, { name: a.name, target: { appId: a.id } });
            }}
          />
        ) : (
          <Row title={t("settings.deck.app")} hint={action.name || undefined}>
            <button type="button" className={styles.button} onClick={() => setPicking(true)}>
              {t("settings.deck.change")}
            </button>
          </Row>
        ))}
      {action.kind === "url" && (
        <Row title={t("settings.deck.url")} hint={t("settings.deck.urlHint")}>
          <input
            type="text"
            className={styles.input}
            value={action.url}
            autoFocus
            spellCheck={false}
            placeholder="github.com"
            aria-label={t("settings.deck.url")}
            onChange={(e) => {
              const url = e.target.value;
              onChange({ kind: "url", url }, { name: url.trim().replace(/^[a-z][a-z0-9+-]*:(\/\/)?/i, "").replace(/^www\./i, "").split(/[/?#:]/)[0] });
            }}
          />
        </Row>
      )}
      {action.kind === "file" && (
        <Row title={t("settings.deck.file")} hint={action.path || t("settings.deck.fileHint")}>
          <button type="button" className={styles.button} onClick={() => pickFile(false)}>
            {t("settings.deck.pickFile")}
          </button>
          <button type="button" className={styles.button} onClick={() => pickFile(true)}>
            {t("settings.deck.pickFolder")}
          </button>
        </Row>
      )}
      {action.kind === "keys" && (
        <KeysField
          value={action.keys}
          onChange={(keys) => {
            onChange({ kind: "keys", keys }, { name: acceleratorKeys(keys).join("+") });
          }}
        />
      )}
      {action.kind === "text" && (
        <div className={`${styles.row} ${styles.deckTextRow}`}>
          <div className={styles.rowText}>
            <span className={styles.rowTitle}>{t("settings.deck.text")}</span>
            <span className={styles.rowHint}>{t("settings.deck.textHint")}</span>
          </div>
          <textarea
            className={styles.deckText}
            value={action.text}
            rows={3}
            maxLength={2000}
            autoFocus
            aria-label={t("settings.deck.text")}
            onChange={(e) => {
              onChange({ kind: "text", text: e.target.value }, { name: e.target.value.trim().split("\n")[0].slice(0, 24) });
            }}
          />
        </div>
      )}
      {action.kind === "mouse" && (
        <Row title={t("settings.deck.mouseTitle")} hint={t("settings.deck.mouseHint")}>
          <select
            className={styles.select}
            value={action.input}
            aria-label={t("settings.deck.mouseTitle")}
            onChange={(e) => {
              const input = e.target.value as (typeof MOUSE)[number];
              onChange({ kind: "mouse", input }, { name: t(`settings.deck.mouse.${input}`) });
            }}
          >
            {MOUSE.map((m) => (
              <option key={m} value={m}>
                {t(`settings.deck.mouse.${m}`)}
              </option>
            ))}
          </select>
        </Row>
      )}
      {action.kind === "media" && (
        <Row title={t("settings.deck.mediaTitle")}>
          <select
            className={styles.select}
            value={action.key}
            aria-label={t("settings.deck.mediaTitle")}
            onChange={(e) => {
              const key = e.target.value as (typeof MEDIA)[number];
              onChange({ kind: "media", key }, { name: t(`settings.deck.media.${key}`), icon: MEDIA_ICONS[key] });
            }}
          >
            {MEDIA.map((m) => (
              <option key={m} value={m}>
                {t(`settings.deck.media.${m}`)}
              </option>
            ))}
          </select>
        </Row>
      )}
      {action.kind === "volume" && (
        <Row title={t("settings.deck.volume")} hint={t("settings.deck.volumeHint")}>
          <NumberField
            value={action.level}
            min={0}
            max={100}
            step={5}
            unit="%"
            label={t("settings.deck.volume")}
            onChange={(n) => onChange({ kind: "volume", level: Math.round(n) }, { name: t("settings.deck.volumeTo", { level: Math.round(n) }) })}
          />
        </Row>
      )}
      {action.kind === "output" && (
        <OutputField value={action} onChange={(o) => onChange({ kind: "output", id: o.id, name: o.name }, { name: o.name.split(" (")[0] })} />
      )}
      {action.kind === "wait" && (
        <Row title={t("settings.deck.wait")} hint={t("settings.deck.waitHint")}>
          <NumberField
            value={action.ms / 1000}
            min={0.1}
            max={60}
            step={0.1}
            unit={t("settings.deck.waitUnit")}
            label={t("settings.deck.wait")}
            onChange={(n) => onChange({ kind: "wait", ms: Math.round(n * 1000) })}
          />
        </Row>
      )}
    </>
  );
}
