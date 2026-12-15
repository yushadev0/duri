/**
 * Settings › Duri Mobile › Deck Buttons: what the phone's buttons do is made
 * here, and only here (src-tauri/src/remote/deck.rs). The phone gets their
 * names and looks and places them on its Deck.
 */
import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState, type CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { DECK_COLORS, DECK_ICONS, deckColor, type DeckColor, type DeckIcon } from "../../packages/protocol/src/deck";
import { Row, Segmented } from "./controls";
import { ActionFields, BUTTON_KINDS, complete, EMPTY, LOOKS, useActionSummary, type About, type Action, type ButtonKind } from "./DeckAction";
import { DECK_ICON_VIEWS } from "./deckIcons";
import { MacroSteps } from "./DeckMacro";
import styles from "./Settings.module.css";

interface Button {
  id: string;
  name: string;
  icon: string;
  color: string;
  image: string | null;
  action: Action;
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

  const change = (next: Action, about?: About) => {
    setAction(next);
    if (about?.name !== undefined) suggest(about.name);
    if (about?.icon) look(about.icon);
    if (about?.target) fetchImage(about.target);
  };

  const changeKind = (kind: ButtonKind) => {
    setAction(EMPTY[kind]);
    setImage(null);
    if (!looked || icon === "app") {
      setIcon(LOOKS[kind].icon);
      setColor(LOOKS[kind].color);
    }
    suggest(kind === "mouse" ? t("settings.deck.mouse.left") : kind === "media" ? t("settings.deck.media.playPause") : kind === "volume" ? t("settings.deck.volumeTo", { level: EMPTY.volume.level }) : "");
  };

  const ready = !!name.trim() && complete(action);
  const save = () =>
    invoke<Button[]>("deck_button_save", { button: { id: button?.id ?? "", name, icon, color, image: icon === "app" ? image : null, action } })
      .then(onDone)
      .catch((e) => setError(String(e)));

  return (
    <section className={styles.group} aria-label={t(button ? "settings.deck.editTitle" : "settings.deck.newTitle")}>
      <Row title={t("settings.deck.does")}>
        <select className={styles.select} value={action.kind} aria-label={t("settings.deck.does")} onChange={(e) => changeKind(e.target.value as ButtonKind)}>
          {BUTTON_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`settings.deck.kinds.${k}`)}
            </option>
          ))}
        </select>
      </Row>

      {action.kind === "macro" ? (
        <MacroSteps steps={action.steps} onChange={(steps) => setAction({ kind: "macro", steps })} />
      ) : (
        <ActionFields key={action.kind} action={action} onChange={change} />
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
              setIcon(v === "app" || action.kind === "wait" ? "app" : LOOKS[action.kind].icon);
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

export function DeckButtons() {
  const { t } = useTranslation();
  const [buttons, setButtons] = useState<Button[]>([]);
  /** The button being edited, "new", or none. */
  const [open, setOpen] = useState<string | null>(null);
  const summary = useActionSummary();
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
            <Row key={b.id} icon={<Face button={b} />} title={b.name} hint={summary(b.action)}>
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
