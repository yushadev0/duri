import { BellRing, Check, CircleSlash, Download, RefreshCw, SquareTerminal } from "lucide-react";
import { useAnimate, useReducedMotion } from "motion/react";
import { useEffect, useState, type ReactNode } from "react";
import { useContent } from "../i18n";
import { clock, minutes, useMedia, useNow } from "../lib/hooks";
import type { Demo } from "./demo";
import { Island, type Size } from "./Island";
import s from "./island.module.css";
import { APPS, Bars, Clipboard, Formats, ICONS, MusicCompact, MusicFull, Notice, Sessions, TONES, tone } from "./views";

const SECONDS = [5, 60, 300];

function Pill({ demo }: { demo: Demo }) {
  const t = useContent();
  const now = useNow();
  const { song, left, job } = demo;
  return (
    <button type="button" className={s.idle} aria-label={t.island.open} onClick={() => demo.open(job ? "convert" : demo.app)}>
      {job ? <i className={s.ring} style={tone(TONES.convert, job.part)} /> : left ? <i className={s.ring} style={tone(TONES.timer, left.now / left.total)} /> : <img src={song.cover} alt="" width={22} height={22} />}
      <span>{job ? `${Math.round(job.part * 100)}%` : left ? minutes(left.now) : clock(now, t.lang)}</span>
      <Bars on={song.playing} color={song.accent} />
    </button>
  );
}

function Note() {
  const t = useContent().island;
  const [text, setText] = useState(t.note);
  return (
    <div className={s.note}>
      <b>{t.noteTitle}</b>
      <textarea value={text} onChange={(e) => setText(e.target.value)} aria-label={t.noteTitle} spellCheck={false} />
      <small>{t.noteHint}</small>
    </div>
  );
}

function Countdown({ demo }: { demo: Demo }) {
  const t = useContent().island;
  return (
    <div className={s.timer}>
      <strong>{minutes(demo.left?.now ?? 0)}</strong>
      <span className={s.choices} style={tone(TONES.timer)}>
        {demo.left ? (
          <button type="button" className={s.pill} onClick={() => demo.count(null)}>
            {t.cancel}
          </button>
        ) : (
          t.durations.map((label, i) => (
            <button type="button" key={label} className={s.pill} onClick={() => demo.count(SECONDS[i])}>
              {label}
            </button>
          ))
        )}
      </span>
    </div>
  );
}

function Expanded({ demo }: { demo: Demo }) {
  const { island: t, lang } = useContent();
  const [copied, setCopied] = useState<number | null>(null);
  const { app, song } = demo;
  return (
    <div className={s.full}>
      <div className={s.body}>
        {app === "music" && <MusicFull song={song} />}
        {app === "sessions" && <Sessions onAsk={() => demo.show("ask")} />}
        {app === "clipboard" && <Clipboard copied={copied} onCopy={setCopied} />}
        {app === "notes" && <Note key={lang} />}
        {app === "timer" && <Countdown demo={demo} />}
        {app === "convert" && (
          <div className={s.empty}>
            <Download size={26} aria-hidden />
            <b>{t.convertEmpty}</b>
            <span>{t.convertEmptyText}</span>
          </div>
        )}
      </div>
      <div className={s.dock}>
        {APPS.map((id) => {
          const Icon = ICONS[id];
          return (
            <button type="button" key={id} aria-pressed={id === app} aria-label={t.apps[id]} title={t.apps[id]} style={tone(TONES[id])} onClick={() => demo.open(id)}>
              <Icon size={16} />
              {id === app && t.apps[id]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** The island in the hero: it looks and behaves like the one on the desktop. */
export function DemoIsland({ demo, file, ref }: { demo: Demo; file: string; ref: React.Ref<HTMLDivElement> }) {
  const t = useContent().island;
  const narrow = useMedia("(max-width: 539px)");
  const still = useReducedMotion();
  const [scope, animate] = useAnimate();
  const { mode, alert, drag } = demo;
  const full = narrow ? 344 : 460;

  useEffect(() => {
    if ((alert === "ask" || alert === "timer") && !still) animate(scope.current, { scale: [1, 1.07, 0.985, 1] }, { duration: 0.6, delay: 0.12 });
  }, [alert, still, animate, scope]);

  // Tapping elsewhere closes it, as clicking another window does.
  const { close } = demo;
  useEffect(() => {
    const away = (e: PointerEvent) => !(e.target as Element).closest("[data-desktop], [data-island]") && close();
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("pointerdown", away);
    addEventListener("keydown", key);
    return () => {
      removeEventListener("pointerdown", away);
      removeEventListener("keydown", key);
    };
  }, [close]);

  let view: string = mode === "expanded" ? `expanded-${demo.app}` : mode;
  let size: Size = mode === "idle" ? { w: 168, h: 34 } : mode === "compact" ? { w: narrow ? 344 : 372, h: 72 } : { w: full, h: 300 };
  let content: ReactNode = mode === "idle" ? <Pill demo={demo} /> : mode === "compact" ? <MusicCompact song={demo.song} /> : <Expanded demo={demo} />;
  let tint: string | undefined = mode === "compact" || demo.app === "music" ? demo.song.accent : undefined;

  if (drag) {
    view = "drag";
    size = drag === "over" ? { w: narrow ? 320 : 340, h: 92 } : { w: 300, h: 72 };
    tint = TONES.convert;
    content = <Notice Icon={Download} color={TONES.convert} title={t.drop} text={t.dropText} />;
  } else if (alert) {
    view = alert;
    size = { w: narrow ? 340 : 380, h: 72 };
    tint = { ask: TONES.timer, timer: TONES.timer, choose: TONES.convert, done: "#30d158", allowed: "#30d158", denied: "#ff6961", copied: TONES.clipboard }[alert];
    const ok = (
      <button type="button" className={s.pill} data-main onClick={demo.dismiss}>
        {t.ok}
      </button>
    );
    if (alert === "ask") {
      size = { w: narrow ? 340 : 400, h: 128 };
      content = (
        <div className={s.formats} style={tone(TONES.timer)}>
          <span className={s.head}>
            <span className={s.glyph}>
              <SquareTerminal size={22} />
            </span>
            <span className={s.meta}>
              <b>{t.ask.project}</b>
              <span>{t.ask.text}</span>
            </span>
          </span>
          <span className={s.choices}>
            <button type="button" className={s.pill} onClick={() => demo.show("denied")}>
              {t.ask.deny}
            </button>
            <button type="button" className={s.pill} data-main onClick={() => demo.show("allowed")}>
              {t.ask.allow}
            </button>
          </span>
        </div>
      );
    } else if (alert === "choose") {
      size = { w: narrow ? 340 : 380, h: 128 };
      content = <Formats file={file} onPick={demo.convert} />;
    } else if (alert === "timer") content = <Notice Icon={BellRing} color={TONES.timer} title={t.timerDone} text={t.timerText} children={ok} />;
    else if (alert === "done") content = <Notice Icon={RefreshCw} color="#30d158" title={t.done} text={t.doneText} />;
    else if (alert === "copied") content = <Notice Icon={Check} color={TONES.clipboard} title={t.copied} text="" />;
    else content = <Notice Icon={alert === "allowed" ? Check : CircleSlash} color={tint} title={t.ask.project} text={t.ask[alert]} />;
  }

  const said = alert === "ask" ? `${t.ask.project}. ${t.ask.text}` : alert === "timer" ? t.timerDone : alert === "done" ? t.done : alert === "allowed" || alert === "denied" ? t.ask[alert] : alert === "choose" ? t.choose : "";
  return (
    <div
      ref={scope}
      data-island
      data-open={mode !== "idle" || !!alert || !!drag}
      role="group"
      aria-label={t.region}
      onPointerEnter={(e) => e.pointerType === "mouse" && demo.point(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && demo.point(false)}
      onClick={(e) => mode === "compact" && !alert && !(e.target as Element).closest("button, input") && demo.open("music")}
    >
      <Island ref={ref} size={size} view={view} tint={tint}>
        {content}
      </Island>
      <span className="sr" aria-live="polite">
        {said}
      </span>
    </div>
  );
}
