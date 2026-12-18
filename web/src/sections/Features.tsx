import { CloudSun, SquareTerminal } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useContent } from "../i18n";
import { Island, type Size } from "../island/Island";
import { Clipboard, Formats, MusicFull, TONES, tone } from "../island/views";
import i from "../island/island.module.css";
import { clock, date, useMedia, useNow, useOnScreen } from "../lib/hooks";
import { useSong } from "../lib/song";
import s from "./features.module.css";

const none = () => {};

function Ask() {
  const t = useContent().island.ask;
  return (
    <div className={i.formats} style={tone(TONES.timer)}>
      <span className={i.head}>
        <span className={i.glyph}>
          <SquareTerminal size={22} />
        </span>
        <span className={i.meta}>
          <b>{t.project}</b>
          <span>{t.text}</span>
        </span>
      </span>
      <span className={i.choices}>
        <span className={`${i.pill} ${s.flat}`}>{t.deny}</span>
        <span className={`${i.pill} ${s.flat}`} data-main>
          {t.allow}
        </span>
      </span>
    </div>
  );
}

/** One island beside the text: it takes the shape of the chapter being read. Only a picture, the working one is in the hero. */
export function Features() {
  const t = useContent();
  const narrow = useMedia("(max-width: 539px)");
  const [box, seen] = useOnScreen<HTMLDivElement>();
  const song = useSong(seen);
  const now = useNow();
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const o = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && setAt(Number((e.target as HTMLElement).dataset.at))), { rootMargin: "-55% 0px -44% 0px" });
    list.current!.querySelectorAll("[data-at]").forEach((el) => o.observe(el));
    return () => o.disconnect();
  }, []);

  const w = narrow ? 320 : 400;
  const id = t.features.chapters[at].id;
  const looks: Record<string, { size: Size; tint?: string; content: ReactNode }> = {
    music: { size: { w, h: 248 }, tint: song.accent, content: <div className={s.pad}>{<MusicFull song={song} />}</div> },
    sessions: { size: { w, h: 132 }, tint: TONES.timer, content: <Ask /> },
    clipboard: { size: { w, h: 232 }, content: <div className={s.pad}>{<Clipboard copied={0} onCopy={none} />}</div> },
    convert: { size: { w: Math.min(w, 360), h: 132 }, tint: TONES.convert, content: <Formats file={t.hero.file} onPick={none} /> },
    taskbar: { size: { w: 110, h: 34 }, content: null },
  };
  const look = looks[id];

  return (
    <section className={`wrap ${s.features}`} id="features">
      <h2>{t.features.title}</h2>
      <div className={s.scene}>
        <div className={s.stage} ref={box} data-look={id} aria-hidden inert>
          {t.features.chapters.map((c) => (
            <i key={c.id} className={s.paper} data-paper={c.id} data-on={c.id === id} />
          ))}
          <Island size={look.size} view={id} tint={look.tint}>
            {look.content}
          </Island>
          <div className={s.bar} data-on={id === "taskbar"}>
            <CloudSun size={26} strokeWidth={1.6} />
            <span>
              <b>{clock(now, t.lang)}</b>
              <span>{date(now, t.lang, { weekday: "long", day: "numeric", month: "long" })}</span>
              <span>CPU 23%, {t.island.songs[0].title}</span>
            </span>
          </div>
        </div>
        <div ref={list}>
          {t.features.chapters.map((c, n) => (
            <article key={c.id} className={s.chapter} data-at={n} data-on={n === at}>
              <h3>{c.title}</h3>
              <p>{c.text}</p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
