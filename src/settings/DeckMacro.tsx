/** The steps of a button that does several things in a row. */
import { ChevronDown, ChevronUp, Timer, Trash2, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActionFields, complete, EMPTY, LOOKS, STEP_KINDS, useActionSummary, type Step } from "./DeckAction";
import { DECK_ICON_VIEWS } from "./deckIcons";
import styles from "./Settings.module.css";

/** As many as the backend keeps (deck.rs › MAX_STEPS). */
const MAX = 30;

export function MacroSteps({ steps, onChange }: { steps: Step[]; onChange: (steps: Step[]) => void }) {
  const { t } = useTranslation();
  const summary = useActionSummary();
  const [open, setOpen] = useState<number | null>(null);

  const move = (from: number, to: number) => {
    const next = [...steps];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
    setOpen((o) => (o === from ? to : o === to ? from : o));
  };
  const remove = (i: number) => {
    onChange(steps.filter((_, n) => n !== i));
    setOpen((o) => (o === null || o === i ? null : o > i ? o - 1 : o));
  };

  return (
    <div className={styles.deckSteps}>
      <div className={styles.rowText}>
        <span className={styles.rowTitle}>{t("settings.deck.macro.title")}</span>
        <span className={styles.rowHint}>{t("settings.deck.macro.hint")}</span>
      </div>
      <ol className={styles.deckStepList}>
        {steps.map((step, i) => {
          const Icon = step.kind === "wait" ? Timer : DECK_ICON_VIEWS[LOOKS[step.kind].icon];
          const name = `${i + 1}. ${summary(step)}`;
          const tool = (label: string, View: LucideIcon, onClick: () => void, disabled = false) => (
            <button type="button" className={styles.deckIcon} title={label} aria-label={`${label}: ${name}`} disabled={disabled} onClick={onClick}>
              <View size={16} aria-hidden />
            </button>
          );
          return (
            <li key={i} className={styles.deckStep}>
              <div className={styles.deckStepHead}>
                <Icon size={16} aria-hidden />
                <button type="button" className={styles.deckStepName} aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                  <span>{name}</span>
                  {!complete(step) && <span className={styles.deckStepTodo}>{t("settings.deck.macro.unfinished")}</span>}
                </button>
                {tool(t("settings.deck.macro.up"), ChevronUp, () => move(i, i - 1), i === 0)}
                {tool(t("settings.deck.macro.down"), ChevronDown, () => move(i, i + 1), i === steps.length - 1)}
                {tool(t("settings.deck.macro.remove"), Trash2, () => remove(i))}
              </div>
              {open === i && <ActionFields key={step.kind} action={step} onChange={(next) => onChange(steps.map((s, n) => (n === i ? next : s)))} />}
            </li>
          );
        })}
      </ol>
      {steps.length < MAX && (
        <select
          className={styles.select}
          value=""
          aria-label={t("settings.deck.macro.add")}
          onChange={(e) => {
            onChange([...steps, EMPTY[e.target.value as Step["kind"]]]);
            setOpen(steps.length);
          }}
        >
          <option value="">{t("settings.deck.macro.add")}</option>
          {STEP_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`settings.deck.kinds.${k}`)}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
