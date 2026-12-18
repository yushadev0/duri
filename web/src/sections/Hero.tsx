import { FileVideo, SquareTerminal } from "lucide-react";
import { motion } from "motion/react";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import durian from "../assets/durian.webp";
import { useContent } from "../i18n";
import { LINKS } from "../lib/links";
import { useDemo } from "../island/demo";
import { DemoIsland } from "../island/DemoIsland";
import { clock, date, useNow, useOnScreen } from "../lib/hooks";
import s from "./hero.module.css";

/** How near the island a dragged file counts as over it. */
const NEAR = 28;

/** The first screen is a desktop: Duri at the top of it works, and the file can be dropped on it. */
export function Hero() {
  const t = useContent();
  const { t: translate } = useTranslation();
  const now = useNow();
  const [section, seen] = useOnScreen<HTMLElement>();
  const demo = useDemo(seen);
  const island = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);
  const [held, setHeld] = useState(false);

  const over = (x: number, y: number) => {
    const r = island.current!.getBoundingClientRect();
    return x > r.left - NEAR && x < r.right + NEAR && y > r.top - NEAR && y < r.bottom + NEAR;
  };

  return (
    <section ref={section} className={s.hero} id="top">
      <div className={s.desktop} data-desktop>
        <div className={s.sky} aria-hidden>
          <i className={s.sun} />
          <i className={s.sea} />
        </div>

        <div className={s.anchor}>
          <DemoIsland demo={demo} file={t.hero.file} ref={island} />
        </div>

        <div className={s.copy}>
          <h1>
            {t.hero.title[0]} <span>{t.hero.title[1]}</span>
          </h1>
          <p>{t.hero.text}</p>
          <div className={s.actions}>
            <a className="button" href={LINKS.installer}>
              {t.hero.download}
            </a>
            <a className="button quiet" href={LINKS.source}>
              {t.hero.source}
            </a>
          </div>
          <small>{translate("hero.facts", { version: __VERSION__ })}</small>
        </div>

        <div className={s.land} aria-hidden>
          <img className={s.durian} src={durian} alt="" fetchPriority="high" />
          <img className={s.reflection} src={durian} alt="" />
        </div>

        <div className={s.icons}>
          <motion.button
            type="button"
            className={s.icon}
            data-held={held}
            aria-label={t.hero.fileLabel}
            drag
            dragSnapToOrigin
            dragMomentum={false}
            dragElastic={1}
            onDragStart={() => {
              dragged.current = true;
              setHeld(true);
              demo.setDrag("away");
            }}
            onDrag={(e) => {
              const p = e as PointerEvent;
              demo.setDrag(over(p.clientX, p.clientY) ? "over" : "away");
            }}
            onDragEnd={(e) => {
              const p = e as PointerEvent;
              setHeld(false);
              if (over(p.clientX, p.clientY)) demo.drop();
              else demo.setDrag(null);
              setTimeout(() => (dragged.current = false), 0);
            }}
            onClick={() => !dragged.current && demo.drop()}
          >
            <span data-kind="file">
              <FileVideo size={26} strokeWidth={1.6} />
            </span>
            {t.hero.file}
          </motion.button>
          <button type="button" className={s.icon} aria-label={t.hero.terminalLabel} onClick={() => demo.show("ask")}>
            <span data-kind="terminal">
              <SquareTerminal size={26} strokeWidth={1.6} />
            </span>
            {t.hero.terminal}
          </button>
        </div>

        <div className={s.taskbar}>
          <p>
            <span className={s.forMouse}>{t.hero.hint}</span>
            <span className={s.forTouch}>{t.hero.hintTouch}</span>
          </p>
          <span className={s.clock}>
            <b>{clock(now, t.lang)}</b>
            {date(now, t.lang, { day: "numeric", month: "long", weekday: "short" })}
          </span>
        </div>
      </div>
    </section>
  );
}
