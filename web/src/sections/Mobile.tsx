import { ArrowDownToLine, ArrowUpFromLine, Camera, Check, CircleCheck, FileDown, FileText, FileUp, Mic, MicOff, Moon, Pause, Play, SkipForward, Smartphone, Volume1, Volume2, VolumeX } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import storeEn from "../assets/app-store-en-us.svg";
import storeTr from "../assets/app-store-tr-tr.svg";
import durian from "../assets/durian.webp";
import { useContent } from "../i18n";
import { LINKS } from "../lib/links";
import { DesktopFile, type Drag } from "../island/DesktopFile";
import { Island, type Size } from "../island/Island";
import i from "../island/island.module.css";
import { Bars, MusicCompact, Notice, TONES, tone } from "../island/views";
import { clock, useNow, useOnScreen } from "../lib/hooks";
import { useSong } from "../lib/song";
import s from "./mobile.module.css";

/** From the phone app's own themes (mobile/src/themes.ts). */
const THEMES = {
  duri: { page: "#000000", tile: "#1c1c1e", ink: "#ffffff", brand: "#a8c93a" },
  nebula: { page: "radial-gradient(90% 45% at 85% 15%, #7d2a96, transparent), radial-gradient(90% 45% at 5% 50%, #3b32a0, transparent), radial-gradient(80% 35% at 75% 92%, #8a356a, transparent), #120a22", tile: "#150c28d9", ink: "#ffffff", brand: "#f09cf0" },
  lavender: { page: "#ddd1fa", tile: "#faf7ff", ink: "#2b2044", brand: "#6444b8" },
  aurora: { page: "radial-gradient(120% 22% at 30% 20%, #1f9a78, transparent), radial-gradient(120% 22% at 75% 45%, #1b7a90, transparent), radial-gradient(120% 24% at 30% 78%, #4c3a96, transparent), #061619", tile: "#081a1ed9", ink: "#ffffff", brand: "#79f0c6" },
  peach: { page: "#ffd9c2", tile: "#fff9f5", ink: "#40200f", brand: "#a4471a" },
};
type Theme = keyof typeof THEMES;
type Hud = "volume" | "shot" | "mic" | "song";
/** The app's own color for files (--accent-files). */
const FILES = "#b5e655";
const filled = { fill: "currentColor", strokeWidth: 1.5 } as const;

/** The phone's Deck and the PC beside it: a tap on one shows on the other. */
export function Mobile() {
  const t = useContent();
  const m = t.mobile;
  const now = useNow();
  const [section, seen] = useOnScreen<HTMLDivElement>();
  const song = useSong(seen);
  const [theme, setTheme] = useState<Theme>("duri");
  const [muted, setMuted] = useState(false);
  const [asleep, setAsleep] = useState(false);
  // `n` changes with every tap, so the same notice starts its time again.
  const [hud, setHud] = useState<{ kind: Hud; n: number } | null>(null);
  const [drag, setDrag] = useState<Drag>(null);
  const [file, setFile] = useState<{ toPc: boolean; part: number } | null>(null);
  const island = useRef<HTMLDivElement>(null);
  const send = (toPc: boolean) => {
    setAsleep(false);
    setHud(null);
    setDrag(null);
    setFile({ toPc, part: 0 });
  };
  // It moves in small steps, then both sides show for a while that it's there.
  useEffect(() => {
    if (!file) return;
    const id = setTimeout(() => setFile(file.part < 1 ? { ...file, part: Math.min(1, file.part + 0.04) } : null), file.part < 1 ? 70 : 3200);
    return () => clearTimeout(id);
  }, [file]);
  const say = (kind: Hud) => {
    setAsleep(false);
    setHud((h) => ({ kind, n: (h?.n ?? 0) + 1 }));
  };
  useEffect(() => {
    if (!hud) return;
    const id = setTimeout(() => setHud(null), 1900);
    return () => clearTimeout(id);
  }, [hud]);

  const still = useReducedMotion();
  const scene = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: scene, offset: ["start end", "center 60%"] });
  const rise = useTransform(scrollYProgress, [0, 1], [still ? 0 : 150, 0]);

  const line = (icon: ReactNode, text: string) => (
    <span className={s.line}>
      {icon}
      {text}
    </span>
  );
  const Speaker = song.volume === 0 ? VolumeX : song.volume < 0.5 ? Volume1 : Volume2;
  let size: Size = { w: 112, h: 30 };
  let content: ReactNode = (
    <span className={i.idle}>
      <img src={song.cover} alt="" width={20} height={20} />
      <Bars on={song.playing} color={song.accent} height={12} />
    </span>
  );
  if (hud?.kind === "volume") {
    size = { w: 210, h: 34 };
    content = (
      <span className={s.line} style={tone("#fff", song.volume)}>
        <Speaker size={16} />
        <span className={i.bar}>
          <i />
        </span>
        {Math.round(song.volume * 100)}
      </span>
    );
  } else if (hud?.kind === "shot") {
    size = { w: 236, h: 34 };
    content = line(<Check size={16} color="#30d158" />, m.shotDone);
  } else if (hud?.kind === "mic") {
    size = { w: 196, h: 34 };
    content = line(muted ? <MicOff size={16} color="#ff6961" /> : <Mic size={16} color={TONES.timer} />, muted ? m.micOff : m.micOn);
  } else if (hud?.kind === "song") {
    size = { w: 290, h: 72 };
    content = <MusicCompact song={song} />;
  }

  const there = file?.part === 1;
  const percent = file && `${Math.round(file.part * 100)}%`;
  let view: string = hud?.kind ?? "idle";
  let tint = hud?.kind === "song" ? song.accent : undefined;
  if (drag) {
    view = "drag";
    tint = FILES;
    size = drag === "over" ? { w: 290, h: 88 } : { w: 264, h: 72 };
    content = <Notice Icon={Smartphone} color={FILES} title={m.drop} text={m.dropText} />;
  } else if (file && !hud) {
    view = there ? "there" : "file";
    if (there) {
      tint = FILES;
      size = { w: 290, h: 72 };
      content = <Notice Icon={Check} color={FILES} title={file.toPc ? m.photo : m.file} text={file.toPc ? m.fromPhone : m.toPhone} />;
    } else {
      const Arrow = file.toPc ? ArrowDownToLine : ArrowUpFromLine;
      size = { w: 150, h: 34 };
      content = (
        <span className={`${s.line} ${s.moving}`} style={tone(FILES, file.part)}>
          <i className={i.ring} />
          <Arrow size={15} />
          {percent}
        </span>
      );
    }
  }

  const look = THEMES[theme];
  const light = theme === "lavender" || theme === "peach";
  const lime = light ? "#4a6b00" : FILES;
  return (
    <section className={s.mobile} id="mobile">
      <div className="wrap" ref={section}>
        <h2>{m.title}</h2>
        <p className="lead">{m.text}</p>

        <div className={s.scene} ref={scene}>
          <div className={s.pc} role="group" aria-label={m.pc} data-asleep={asleep} onClick={() => setAsleep(false)}>
            <div className={s.wall} aria-hidden>
              <img src={durian} alt="" loading="lazy" />
            </div>
            <div className={s.top} inert>
              {!muted && (
                <span className={s.badge}>
                  <Mic size={14} />
                </span>
              )}
              <Island ref={island} size={size} view={view} tint={tint}>
                {content}
              </Island>
            </div>
            <div className={s.desk} inert={asleep}>
              <DesktopFile island={island} label={m.fileLabel} onDrag={setDrag} onDrop={() => send(false)}>
                <span>
                  <FileText size={26} strokeWidth={1.6} />
                </span>
                {m.file}
              </DesktopFile>
            </div>
            <div className={s.strip} aria-hidden>
              {clock(now, t.lang)}
            </div>
            {hud?.kind === "shot" && <i key={hud.n} className={s.flash} aria-hidden />}
            {asleep && (
              <button type="button" className={s.sleep} onClick={() => setAsleep(false)}>
                <Moon size={22} />
                <b>{m.asleep}</b>
                {m.wake}
              </button>
            )}
          </div>

          <motion.div className={s.phone} style={{ y: rise }}>
            <div className={s.display} role="group" aria-label={m.phone} style={{ "--page": look.page, "--tile": look.tile, "--ink": look.ink, "--brand": look.brand } as CSSProperties}>
              <b className={s.deckTitle}>{m.deck}</b>
              <div className={s.deck}>
                <div className={`${s.tile} ${s.music}`} style={{ backgroundImage: `linear-gradient(transparent 30%, rgb(0 0 0 / 0.72)), url(${song.cover})` }}>
                  <b>{t.island.songs[song.at].title}</b>
                  <span>
                    <button
                      type="button"
                      aria-label={song.playing ? t.island.pause : t.island.play}
                      onClick={() => {
                        song.toggle();
                        say("song");
                      }}
                    >
                      {song.playing ? <Pause size={24} {...filled} /> : <Play size={24} {...filled} />}
                    </button>
                    <button
                      type="button"
                      aria-label={t.island.next}
                      onClick={() => {
                        song.skip();
                        say("song");
                      }}
                    >
                      <SkipForward size={24} {...filled} />
                    </button>
                  </span>
                </div>
                <label className={`${s.tile} ${s.volume}`} style={{ "--v": song.volume } as CSSProperties}>
                  <i />
                  <Speaker size={22} />
                  {Math.round(song.volume * 100)}%
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(song.volume * 100)}
                    aria-label={t.island.volume}
                    onChange={(e) => {
                      song.setVolume(Number(e.target.value) / 100);
                      say("volume");
                    }}
                  />
                </label>
                <button type="button" className={s.tile} onClick={() => say("shot")}>
                  <Camera size={24} color={light ? "#1a7a38" : "#30d158"} />
                  {m.shot}
                </button>
                <button
                  type="button"
                  className={s.tile}
                  aria-pressed={muted}
                  onClick={() => {
                    setMuted(!muted);
                    say("mic");
                  }}
                >
                  {muted ? <MicOff size={24} color={light ? "#b3261e" : "#ff6961"} /> : <Mic size={24} color={light ? "#8a5200" : "#ff9f0a"} />}
                  {m.mic}
                </button>
                <button
                  type="button"
                  className={s.tile}
                  aria-pressed={asleep}
                  onClick={() => {
                    setHud(null);
                    setAsleep(true);
                  }}
                >
                  <Moon size={24} color="var(--brand)" />
                  {m.sleep}
                </button>
                <button type="button" className={s.tile} onClick={() => send(true)}>
                  {file?.toPc && there ? <Check size={24} color={lime} /> : <FileUp size={24} color={lime} />}
                  {file?.toPc ? (there ? m.sent : percent) : m.send}
                  {file?.toPc && !there && <i className={s.progress} style={tone(lime, file.part)} />}
                </button>
              </div>
              <AnimatePresence>
                {file && !file.toPc && (
                  <motion.div className={s.arrived} initial={{ y: still ? 0 : 130, opacity: still ? 0 : 1 }} animate={{ y: 0, opacity: 1 }} exit={{ y: still ? 0 : 130, opacity: still ? 0 : 1 }} transition={{ type: "spring", visualDuration: 0.36, bounce: 0.1 }}>
                    {there ? <CircleCheck size={26} color={lime} /> : <FileDown size={26} color={lime} />}
                    <span>
                      <b>{m.file}</b>
                      {there ? m.received : percent}
                      {!there && <i className={s.progress} style={tone(lime, file.part)} />}
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </div>

        <div className={s.below}>
          <fieldset className={s.themes}>
            <legend>{m.themes}</legend>
            {(Object.keys(THEMES) as Theme[]).map((id) => (
              <label key={id}>
                <input type="radio" name="theme" checked={id === theme} onChange={() => setTheme(id)} />
                <i style={{ background: THEMES[id].page }} />
                {m.themeNames[id]}
              </label>
            ))}
          </fieldset>
          <div className={s.facts}>
            <a href={LINKS.store}>
              <img src={t.lang === "tr" ? storeTr : storeEn} alt={m.store} height={50} />
            </a>
            <p>{m.facts}</p>
            <p>{m.privacy}</p>
          </div>
        </div>
        <span className="sr" aria-live="polite">
          {asleep ? m.asleep : there && !hud ? (file.toPc ? `${m.photo}. ${m.fromPhone}` : `${m.file}. ${m.toPhone}`) : hud?.kind === "shot" ? m.shotDone : hud?.kind === "mic" ? (muted ? m.micOff : m.micOn) : ""}
        </span>
      </div>
    </section>
  );
}
