import { motion, useMotionValueEvent, useReducedMotion, useScroll } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { useContent } from "../i18n";
import { SONGS } from "../lib/song";
import s from "./idle.module.css";

/** Idle Mode: the page's scroll is the song's position. */
export function Idle() {
  const t = useContent();
  const ref = useRef<HTMLElement>(null);
  const still = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end end"] });
  const [at, setAt] = useState(0);
  const count = t.idle.lines.length;
  const [full, setFull] = useState(false);
  useMotionValueEvent(scrollYProgress, "change", (v) => {
    setAt(Math.min(count - 1, Math.max(0, Math.floor(v * count))));
    setFull(v > 0 && v < 1);
  });
  // Idle Mode covers everything, so the page's bar leaves too (app.module.css).
  useEffect(() => {
    document.documentElement.toggleAttribute("data-full", full);
    return () => document.documentElement.removeAttribute("data-full");
  }, [full]);

  return (
    <section ref={ref} className={s.idle} style={{ "--lines": count } as React.CSSProperties}>
      <div className={s.screen}>
        <header>
          <h2>{t.idle.title}</h2>
          <p>{t.idle.text}</p>
        </header>
        <div className={s.player}>
          <div className={s.song}>
            <img src={SONGS[0].cover} alt="" width={320} height={320} loading="lazy" />
            <span>
              <b>{t.island.songs[0].title}</b>
              {t.island.songs[0].artist}
            </span>
            <span className={s.rail} aria-hidden>
              <motion.i style={{ scaleX: scrollYProgress }} />
            </span>
          </div>
          <div className={s.window}>
            <motion.ol animate={{ y: `calc(${at} * var(--step) * -1)` }} transition={still ? { duration: 0 } : { type: "spring", visualDuration: 0.5, bounce: 0.1 }}>
              {t.idle.lines.map((line, n) => (
                <li key={line} data-far={Math.min(3, Math.abs(n - at))}>
                  {line}
                </li>
              ))}
            </motion.ol>
          </div>
        </div>
      </div>
    </section>
  );
}
