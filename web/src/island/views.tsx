import { Check, ClipboardList, Copy, FileVideo, Music2, NotebookPen, Pause, Play, RefreshCw, SkipBack, SkipForward, SquareTerminal, Timer, Volume1, type LucideIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { useContent } from "../i18n";
import { minutes } from "../lib/hooks";
import type { Song } from "../lib/song";
import s from "./island.module.css";

export type App = "music" | "sessions" | "clipboard" | "notes" | "timer" | "convert";
export const TONES: Record<App, string> = { music: "#ff5c72", sessions: "#cf7dfa", clipboard: "#7db0ff", notes: "#ffd60a", timer: "#ff9f0a", convert: "#a09dff" };
export const ICONS: Record<App, LucideIcon> = { music: Music2, sessions: SquareTerminal, clipboard: ClipboardList, notes: NotebookPen, timer: Timer, convert: RefreshCw };
export const APPS = Object.keys(TONES) as App[];

const filled = { fill: "currentColor", strokeWidth: 1.5 } as const;
export const tone = (color: string, v = 0) => ({ "--tone": color, "--v": v }) as CSSProperties;

export const Bars = ({ on, color, height = 14 }: { on: boolean; color: string; height?: number }) => (
  <span className={s.bars} data-on={on} style={{ color, height }} aria-hidden>
    <i />
    <i />
    <i />
    <i />
  </span>
);

interface BarProps {
  value: number;
  label: string;
  color: string;
  onChange: (v: number) => void;
}
/** A bar that can be dragged; with the keyboard too, as it is an ordinary range input underneath. */
export function Bar({ value, label, color, onChange }: BarProps) {
  return (
    <span className={s.bar} style={tone(color, value)}>
      <i />
      <input type="range" min={0} max={100} value={Math.round(value * 100)} aria-label={label} onChange={(e) => onChange(Number(e.target.value) / 100)} />
    </span>
  );
}

const PlayPause = ({ song, size }: { song: Song; size: number }) => {
  const t = useContent().island;
  const Icon = song.playing ? Pause : Play;
  return (
    <button type="button" className={s.round} data-large={size > 20 || undefined} aria-label={song.playing ? t.pause : t.play} onClick={song.toggle}>
      <Icon size={size} {...filled} />
    </button>
  );
};

export function MusicCompact({ song }: { song: Song }) {
  const t = useContent().island;
  return (
    <div className={s.compact}>
      <img src={song.cover} alt="" width={48} height={48} className={s.cover} draggable={false} />
      <span className={s.meta}>
        <b>{t.songs[song.at].title}</b>
        <span>{t.songs[song.at].artist}</span>
      </span>
      <PlayPause song={song} size={18} />
      <button type="button" className={s.round} aria-label={t.next} onClick={song.skip}>
        <SkipForward size={18} {...filled} />
      </button>
    </div>
  );
}

export function MusicFull({ song }: { song: Song }) {
  const t = useContent().island;
  return (
    <div className={s.music}>
      <div className={s.head}>
        <img src={song.cover} alt="" width={64} height={64} className={s.coverLarge} draggable={false} />
        <span className={s.meta}>
          <b className={s.large}>{t.songs[song.at].title}</b>
          <span>{t.songs[song.at].artist}</span>
        </span>
        <Bars on={song.playing} color={song.accent} height={20} />
      </div>
      <div>
        <Bar value={song.pos / song.length} label={t.seek} color={song.accent} onChange={song.seek} />
        <span className={s.times}>
          <span>{minutes(song.pos)}</span>
          <span>−{minutes(song.length - song.pos)}</span>
        </span>
      </div>
      <div className={s.transport}>
        <button type="button" className={s.round} aria-label={t.previous} onClick={song.back}>
          <SkipBack size={20} {...filled} />
        </button>
        <PlayPause song={song} size={26} />
        <button type="button" className={s.round} aria-label={t.next} onClick={song.skip}>
          <SkipForward size={20} {...filled} />
        </button>
      </div>
      <div className={s.volume}>
        <Volume1 size={17} aria-hidden />
        <Bar value={song.volume} label={t.volume} color={song.accent} onChange={song.setVolume} />
        <span>{Math.round(song.volume * 100)}</span>
      </div>
    </div>
  );
}

interface NoticeProps {
  Icon: LucideIcon;
  color: string;
  title: string;
  text: string;
  children?: ReactNode;
}
/** An icon, a title and a line under it, with what can be done on the right. */
export function Notice({ Icon, color, title, text, children }: NoticeProps) {
  return (
    <div className={s.compact} style={tone(color)}>
      <span className={s.glyph}>
        <Icon size={22} />
      </span>
      <span className={s.meta}>
        <b>{title}</b>
        <span>{text}</span>
      </span>
      {children}
    </div>
  );
}

export function Sessions({ waiting, onAsk }: { waiting?: boolean; onAsk?: () => void }) {
  const t = useContent().island;
  return (
    <div className={s.list}>
      {t.sessions.map((x, i) => (
        <span key={x.project} className={s.row}>
          <i className={s.dot} data-state={i ? "done" : waiting ? "wait" : "work"} />
          <span className={s.meta}>
            <b>{x.project}</b>
            <span>{x.agent}</span>
          </span>
          <span className={s.state}>{waiting && !i ? t.waiting : x.state}</span>
        </span>
      ))}
      {onAsk && (
        <button type="button" className={s.pill} style={tone(TONES.sessions)} onClick={onAsk}>
          {t.askAgain}
        </button>
      )}
    </div>
  );
}

export function Clipboard({ copied, onCopy }: { copied?: number | null; onCopy: (i: number) => void }) {
  const t = useContent().island;
  return (
    <div className={s.list}>
      {t.clipboard.map((x, i) => (
        <button type="button" key={x} className={s.row} data-pick onClick={() => onCopy(i)} aria-label={`${t.copy}: ${x}`}>
          {x.startsWith("#") && <i className={s.swatch} style={{ background: x }} />}
          <span className={s.clip}>{x}</span>
          {copied === i ? (
            <span className={s.state}>
              <Check size={14} /> {t.copied}
            </span>
          ) : (
            <Copy size={15} className={s.faint} />
          )}
        </button>
      ))}
    </div>
  );
}

const FORMATS = ["MP4", "GIF", "MP3"];
export function Formats({ file, onPick }: { file: string; onPick: (f: string) => void }) {
  const t = useContent().island;
  return (
    <div className={s.formats} style={tone(TONES.convert)}>
      <span className={s.head}>
        <span className={s.glyph}>
          <FileVideo size={22} />
        </span>
        <span className={s.meta}>
          <b>{file}</b>
          <span>{t.choose}</span>
        </span>
      </span>
      <span className={s.choices}>
        {FORMATS.map((f) => (
          <button type="button" key={f} className={s.pill} onClick={() => onPick(f)}>
            {f}
          </button>
        ))}
      </span>
    </div>
  );
}
