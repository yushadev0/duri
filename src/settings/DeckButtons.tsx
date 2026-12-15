/**
 * Settings › Duri Mobile › Deck Buttons: what the phone's buttons do is made
 * here, and only here (src-tauri/src/remote/deck.rs). The phone gets their
 * names and looks and places them on its Deck.
 */
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { DECK_COLORS, DECK_ICONS, deckColor, type DeckColor, type DeckIcon } from "../../packages/protocol/src/deck";
import { acceleratorKeys } from "../lib/shortcuts";
import { Row, Segmented } from "./controls";
import { DECK_ICON_VIEWS } from "./deckIcons";
import { joinKeys, KEY_GROUPS, keysFromEvent, MODIFIERS, splitKeys } from "./deckKeys";
import styles from "./Settings.module.css";

const MOUSE = ["left", "right", "middle", "double", "back", "forward", "scrollUp", "scrollDown"] as const;
const MEDIA = ["playPause", "next", "previous", "stop", "mute", "volumeDown", "volumeUp"] as const;

type Action =
  | { kind: "app"; id: string }
  | { kind: "url"; url: string }
  | { kind: "file"; path: string }
  | { kind: "keys"; keys: string }
  | { kind: "text"; text: string }
  | { kind: "mouse"; input: (typeof MOUSE)[number] }
  | { kind: "media"; key: (typeof MEDIA)[number] };
type Kind = Action["kind"];
const KINDS: Kind[] = ["app", "url", "file", "keys", "text", "mouse", "media"];

interface Button {
  id: string;
  name: string;
  icon: string;
  color: string;
  image: string | null;
  action: Action;
}

interface App {
  id: string;
  name: string;
}

const EMPTY: Record<Kind, Action> = {
  app: { kind: "app", id: "" },
  url: { kind: "url", url: "" },
  file: { kind: "file", path: "" },
  keys: { kind: "keys", keys: "" },
  text: { kind: "text", text: "" },
  mouse: { kind: "mouse", input: "left" },
  media: { kind: "media", key: "playPause" },
};

/** What a new button of each kind looks like until the person picks. */
const LOOKS: Record<Kind, { icon: DeckIcon; color: DeckColor }> = {
  app: { icon: "AppWindow", color: "blue" },
  url: { icon: "Globe", color: "cyan" },
  file: { icon: "Folder", color: "yellow" },
  keys: { icon: "Keyboard", color: "purple" },
  text: { icon: "Type", color: "mint" },
  mouse: { icon: "Mouse", color: "white" },
  media: { icon: "Play", color: "red" },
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

function complete(a: Action): boolean {
  switch (a.kind) {
    case "app":
      return !!a.id;
    case "url":
      return !!a.url.trim() && !/\s/.test(a.url.trim());
    case "file":
      return !!a.path.trim();
    case "keys":
      return !!a.keys;
    case "text":
      return !!a.text;
    default:
      return true;
  }
}

/** The button as the phone draws it. */
function Face({ button }: { button: Pick<Button, "icon" | "color" | "image"> }) {
  const Icon = DECK_ICON_VIEWS[button.icon as DeckIcon] ?? DECK_ICON_VIEWS.AppWindow;
  return (
    <span className={styles.appIcon} style={{ "--tone": deckColor(button.color) } as CSSProperties} aria-hidden>
      {button.icon === "app" && button.image ? <img src={button.image} alt="" className={styles.deckImage} /> : <Icon size={18} />}
    </span>
  );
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

function Editor({ button, onDone }: { button: Button | null; onDone: (buttons?: Button[]) => void }) {
  const { t } = useTranslation();
  const [action, setAction] = useState<Action>(button?.action ?? EMPTY.app);
  const [name, setName] = useState(button?.name ?? "");
  /** Until the person types a name or picks a look, they follow the action. */
  const [named, setNamed] = useState(!!button);
  const [looked, setLooked] = useState(!!button);
  const [icon, setIcon] = useState(button?.icon ?? LOOKS.app.icon);
  const [color, setColor] = useState(button?.color ?? LOOKS.app.color);
  const [image, setImage] = useState(button?.image ?? null);
  const [picking, setPicking] = useState(!button);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const suggest = (text: string) => {
    if (!named) setName(text.slice(0, 60));
  };
  const look = (i: string, c?: string) => {
    if (looked) return;
    setIcon(i);
    if (c) setColor(c);
  };

  /** The app's or file's own icon: the best look there is for it. */
  const fetchImage = (target: { appId: string } | { path: string }) => {
    invoke<string | null>("deck_icon", target)
      .then((png) => {
        setImage(png);
        if (png) look("app");
      })
      .catch(() => {});
  };

  const changeKind = (kind: Kind) => {
    setAction(EMPTY[kind]);
    setImage(null);
    setPicking(kind === "app");
    if (!looked || icon === "app") {
      setIcon(LOOKS[kind].icon);
      setColor(LOOKS[kind].color);
    }
    suggest(kind === "mouse" ? t("settings.deck.mouse.left") : kind === "media" ? t("settings.deck.media.playPause") : "");
  };

  const pickFile = async (folder: boolean) => {
    const path = await invoke<string | null>("deck_pick", { folder }).catch(() => null);
    if (!path) return;
    setAction({ kind: "file", path });
    suggest(folder ? fileName(path) : fileName(path).replace(/\.[^.]+$/, ""));
    fetchImage({ path });
  };

  const ready = !!name.trim() && complete(action);
  const save = () =>
    invoke<Button[]>("deck_button_save", { button: { id: button?.id ?? "", name, icon, color, image: icon === "app" ? image : null, action } })
      .then(onDone)
      .catch((e) => setError(String(e)));

  return (
    <section className={styles.group} aria-label={t(button ? "settings.deck.editTitle" : "settings.deck.newTitle")}>
      <Row title={t("settings.deck.does")}>
        <select className={styles.select} value={action.kind} aria-label={t("settings.deck.does")} onChange={(e) => changeKind(e.target.value as Kind)}>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`settings.deck.kinds.${k}`)}
            </option>
          ))}
        </select>
      </Row>

      {action.kind === "app" &&
        (picking ? (
          <AppPicker
            onPick={(a) => {
              setAction({ kind: "app", id: a.id });
              setPicking(false);
              suggest(a.name);
              fetchImage({ appId: a.id });
            }}
          />
        ) : (
          <Row title={t("settings.deck.app")} hint={name}>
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
              setAction({ kind: "url", url });
              suggest(url.trim().replace(/^[a-z][a-z0-9+-]*:(\/\/)?/i, "").replace(/^www\./i, "").split(/[/?#:]/)[0]);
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
            setAction({ kind: "keys", keys });
            suggest(acceleratorKeys(keys).join("+"));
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
              setAction({ kind: "text", text: e.target.value });
              suggest(e.target.value.trim().split("\n")[0].slice(0, 24));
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
              setAction({ kind: "mouse", input });
              suggest(t(`settings.deck.mouse.${input}`));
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
              setAction({ kind: "media", key });
              suggest(t(`settings.deck.media.${key}`));
              look(MEDIA_ICONS[key]);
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

      <Row title={t("settings.deck.name")} icon={<Face button={{ icon, color, image }} />}>
        <input
          type="text"
          className={styles.input}
          value={name}
          maxLength={60}
          aria-label={t("settings.deck.name")}
          onChange={(e) => {
            setName(e.target.value);
            setNamed(!!e.target.value);
          }}
        />
      </Row>
      {image && (
        <Row title={t("settings.deck.icon")}>
          <Segmented
            value={icon === "app" ? "app" : "symbol"}
            label={t("settings.deck.icon")}
            options={[
              { value: "app", label: t("settings.deck.iconOwn") },
              { value: "symbol", label: t("settings.deck.iconSymbol") },
            ]}
            onChange={(v) => {
              setLooked(true);
              setIcon(v === "app" ? "app" : LOOKS[action.kind].icon);
            }}
          />
        </Row>
      )}
      {icon !== "app" && (
        <div className={styles.deckLooks}>
          <div className={styles.deckColors} role="radiogroup" aria-label={t("settings.deck.color")}>
            {(Object.keys(DECK_COLORS) as DeckColor[]).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={t(`settings.deck.colors.${c}`)}
                title={t(`settings.deck.colors.${c}`)}
                className={styles.deckColor}
                style={{ "--tone": DECK_COLORS[c] } as CSSProperties}
                onClick={() => {
                  setLooked(true);
                  setColor(c);
                }}
              />
            ))}
          </div>
          <div className={styles.deckIcons} role="radiogroup" aria-label={t("settings.deck.icon")}>
            {DECK_ICONS.map((i) => {
              const Icon = DECK_ICON_VIEWS[i];
              return (
                <button
                  key={i}
                  type="button"
                  role="radio"
                  aria-checked={icon === i}
                  aria-label={i}
                  className={styles.deckIcon}
                  onClick={() => {
                    setLooked(true);
                    setIcon(i);
                  }}
                >
                  <Icon size={18} aria-hidden />
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className={styles.notice}>
        {error && (
          <span className={styles.rowHint} role="alert">
            {t(`settings.deck.errors.${error}`, t("settings.deck.errors.other"))}
          </span>
        )}
        <div className={styles.noticeActions}>
          {button && (
            <button
              type="button"
              className={`${confirm ? styles.buttonDanger : styles.button} ${styles.deckDelete}`}
              onBlur={() => setConfirm(false)}
              onClick={() =>
                confirm
                  ? invoke<Button[]>("deck_button_delete", { id: button.id })
                      .then(onDone)
                      .catch((e) => setError(String(e)))
                  : setConfirm(true)
              }
            >
              {t(confirm ? "settings.deck.deleteConfirm" : "settings.deck.delete")}
            </button>
          )}
          <button type="button" className={styles.button} onClick={() => onDone()}>
            {t("settings.mobile.cancel")}
          </button>
          <button type="button" className={styles.buttonPrimary} disabled={!ready} onClick={save}>
            {t("settings.deck.save")}
          </button>
        </div>
      </div>
    </section>
  );
}

/** What a button does, in a line under its name. */
function useSummary() {
  const { t } = useTranslation();
  return ({ action: a }: Button) => {
    const kind = t(`settings.deck.kinds.${a.kind}`);
    switch (a.kind) {
      case "app":
        return kind;
      case "url":
        return `${kind} · ${a.url}`;
      case "file":
        return `${kind} · ${a.path}`;
      case "keys":
        return `${kind} · ${acceleratorKeys(a.keys).join("+")}`;
      case "text":
        return `${kind} · ${a.text.split("\n")[0].slice(0, 60)}`;
      case "mouse":
        return `${kind} · ${t(`settings.deck.mouse.${a.input}`)}`;
      case "media":
        return `${kind} · ${t(`settings.deck.media.${a.key}`)}`;
    }
  };
}

export function DeckButtons() {
  const { t } = useTranslation();
  const [buttons, setButtons] = useState<Button[]>([]);
  /** The button being edited, "new", or none. */
  const [open, setOpen] = useState<string | null>(null);
  const summary = useSummary();
  useEffect(() => {
    invoke<Button[]>("deck_buttons").then(setButtons).catch(() => {});
  }, []);

  const done = (next?: Button[]) => {
    if (next) setButtons(next);
    setOpen(null);
  };

  return (
    <>
      <h2 className={styles.groupTitle}>{t("settings.deck.title")}</h2>
      {open ? (
        <Editor key={open} button={buttons.find((b) => b.id === open) ?? null} onDone={done} />
      ) : (
        <section className={styles.group}>
          {buttons.map((b) => (
            <Row key={b.id} icon={<Face button={b} />} title={b.name} hint={summary(b)}>
              <button type="button" className={styles.button} aria-label={`${t("settings.deck.edit")}: ${b.name}`} onClick={() => setOpen(b.id)}>
                {t("settings.deck.edit")}
              </button>
            </Row>
          ))}
          <Row title={t("settings.deck.newTitle")} hint={t("settings.deck.newHint")}>
            <button type="button" className={styles.buttonPrimary} onClick={() => setOpen("new")}>
              {t("settings.deck.new")}
            </button>
          </Row>
        </section>
      )}
      <p className={styles.paneNote}>{t("settings.deck.note")}</p>
    </>
  );
}
