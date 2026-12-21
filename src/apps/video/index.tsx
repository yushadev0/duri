import {
  ArrowDownToLine,
  AudioLines,
  Check,
  CircleAlert,
  ClipboardPaste,
  Film,
  FolderOpen,
  Link2,
  ListVideo,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { IconButton, TextButton } from "../../components/Button";
import { Ring } from "../../components/Ring";
import { useIsland } from "../../island/context";
import type { Activity, DuriApp, IconProps } from "../types";
import {
  chosenHeight,
  estimate,
  formatBytes,
  formatClock,
  heightLabel,
  heightsFor,
  host,
  isReady,
  secondsLeft,
  startVideo,
  useDraft,
  useFresh,
  useVideo,
  videoActions,
  type AudioFormat,
  type Draft,
  type Job,
  type Kind,
  type Snapshot,
} from "./store";
import styles from "./video.module.css";
import { usePackaged } from "../../lib/packaged";

const ACCENT = "var(--accent-video)";
const GREY = "var(--island-fg)";

/** The job the island talks about: the one running, else the next queued. */
function currentJob(jobs: Job[]): Job | undefined {
  return (
    jobs.find((j) => j.status === "running") ??
    jobs.find((j) => j.status === "queued")
  );
}

function useLatestFresh(): Job | undefined {
  const { jobs } = useVideo();
  const fresh = useFresh();
  const last = fresh[fresh.length - 1];
  return last === undefined ? undefined : jobs.find((j) => j.id === last);
}

/** Tools download progress (0…1), or null when nothing is downloading. */
function toolsProgress(s: Snapshot): number | null {
  return s.tools.state === "downloading" ? s.tools.progress : null;
}

/** yt-dlp's extractor name as people write the site ("Youtube" → "YouTube"). */
const SITE_NAMES: Record<string, string> = {
  Youtube: "YouTube",
  YoutubeTab: "YouTube",
  Twitter: "X",
  Soundcloud: "SoundCloud",
  Generic: "",
};
const siteName = (site: string | null) => (site ? (SITE_NAMES[site] ?? site) : null);

const percent = (p: number | null | undefined) =>
  `${Math.floor((p ?? 0) * 100)}%`;

function speed(bytes: number) {
  return `${formatBytes(bytes)}/s`;
}

/** "42% · 3 MB/s · 1:20 left", "Finishing…", "Waiting". */
function useJobDetail() {
  const { t } = useTranslation();
  return (job: Job): string => {
    switch (job.status) {
      case "queued":
        return t("video.queued");
      case "running": {
        if (job.finishing) return t("video.finishing");
        if (job.progress === null) return t("video.starting");
        const left = secondsLeft(job);
        return [
          percent(job.progress),
          job.speed > 0 ? speed(job.speed) : null,
          left !== null ? t("video.left", { time: formatClock(left) }) : null,
        ]
          .filter(Boolean)
          .join(" · ");
      }
      case "done":
        return job.output
          ? (job.output.split("\\").pop() ?? t("video.done"))
          : t("video.done");
      case "failed":
        return job.error ?? t("video.failed");
      case "cancelled":
        return t("video.cancelled");
    }
  };
}

/** A video's thumbnail, or an icon tile when there is none (or it won't load). */
function Thumb({
  src,
  kind,
  className,
}: {
  src: string | null | undefined;
  kind?: Kind;
  className?: string;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const cls = `${styles.thumb} ${className ?? ""}`;
  if (src && broken !== src) {
    return (
      <img
        className={cls}
        src={src}
        alt=""
        referrerPolicy="no-referrer"
        draggable={false}
        onError={() => setBroken(src)}
      />
    );
  }
  return (
    <span className={`${cls} ${styles.thumbNone}`}>
      {kind === "audio" ? <AudioLines size={18} /> : <Film size={18} />}
    </span>
  );
}

// ---------- drop target ----------

/** What the island turns into while a link is dragged over it. */
function Drop({ link }: { link: string }) {
  const { t } = useTranslation();
  return (
    <div className={styles.drop}>
      <span className={styles.dropRing} aria-hidden />
      <span className={styles.dropTile}>
        <ArrowDownToLine size={20} />
      </span>
      <div className={styles.meta}>
        <span className={styles.title}>{t("video.dropTitle")}</span>
        <span className={styles.detail}>{host(link)}</span>
      </div>
    </div>
  );
}

// ---------- pill, bubble, compact ----------

function Pill() {
  const snap = useVideo();
  const draft = useDraft();
  const done = useLatestFresh();
  const job = currentJob(snap.jobs);
  const tools = toolsProgress(snap);
  const progress = job?.progress ?? tools ?? 0;
  return (
    <div className={styles.pill}>
      <Ring
        progress={job || tools !== null ? progress : done ? 1 : 0}
        size={20}
        color={ACCENT}
      >
        {done?.status === "failed" && !job ? (
          <CircleAlert size={11} color="var(--accent-stop)" />
        ) : (
          <ArrowDownToLine size={10} color={ACCENT} />
        )}
      </Ring>
      <span className={`${styles.pillText} tabular`} style={{ color: ACCENT }}>
        {job ? (
          job.finishing || job.progress === null ? (
            "…"
          ) : (
            percent(progress)
          )
        ) : tools !== null ? (
          percent(tools)
        ) : done ? (
          done.status === "failed" ? (
            <X size={15} color="var(--accent-stop)" />
          ) : (
            <Check size={16} />
          )
        ) : draft ? (
          <Link2 size={15} />
        ) : null}
      </span>
    </div>
  );
}

function Minimal() {
  const snap = useVideo();
  const job = currentJob(snap.jobs);
  return (
    <Ring
      progress={job?.progress ?? toolsProgress(snap) ?? 0}
      size={22}
      color={ACCENT}
    >
      <ArrowDownToLine size={11} color={ACCENT} />
    </Ring>
  );
}

function Compact() {
  const { t } = useTranslation();
  const snap = useVideo();
  const draft = useDraft();
  const done = useLatestFresh();
  const job = currentJob(snap.jobs);
  const detail = useJobDetail();
  const tools = toolsProgress(snap);

  if (done && !job) {
    const failed = done.status === "failed";
    return (
      <div className={styles.compact} role="status">
        {failed ? (
          <span className={styles.tile} data-tone="stop">
            <CircleAlert size={20} />
          </span>
        ) : (
          <span className={styles.compactThumb}>
            <Thumb src={done.thumbnail} kind={done.options.kind} />
            <span className={styles.thumbBadge}>
              <Check size={12} strokeWidth={3} />
            </span>
          </span>
        )}
        <div className={styles.meta}>
          <span className={styles.title}>
            {failed ? t("video.failed") : t("video.downloaded")}
          </span>
          <span className={styles.detail}>
            {failed ? done.error : done.title}
          </span>
        </div>
        {failed || !done.output ? (
          <TextButton
            variant="tinted"
            tone={GREY}
            onClick={videoActions.dismissFresh}
          >
            {t("video.close")}
          </TextButton>
        ) : (
          <TextButton
            variant="filled"
            tone={ACCENT}
            onClick={() => {
              videoActions.reveal(done.output!);
              videoActions.dismissFresh();
            }}
          >
            {t("video.showInFolder")}
          </TextButton>
        )}
      </div>
    );
  }

  if (job) {
    const waiting =
      snap.jobs.filter((j) => j.status === "queued").length -
      (job.status === "queued" ? 1 : 0);
    return (
      <div className={styles.compact}>
        <Ring progress={job.progress ?? 0} size={44} stroke={4} color={ACCENT}>
          {job.options.kind === "audio" ? (
            <AudioLines size={16} color={ACCENT} />
          ) : (
            <ArrowDownToLine size={16} color={ACCENT} />
          )}
        </Ring>
        <div className={styles.meta}>
          <span className={styles.title}>{job.title}</span>
          <span className={`${styles.detail} tabular`}>
            {[
              detail(job),
              waiting > 0 ? t("video.waiting", { count: waiting }) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        <IconButton
          label={t("video.cancel")}
          size={36}
          variant="tinted"
          tone={GREY}
          onClick={() => videoActions.cancel(job.id)}
        >
          <X size={16} />
        </IconButton>
      </div>
    );
  }

  if (tools !== null) {
    return (
      <div className={styles.compact}>
        <Ring progress={tools} size={44} stroke={4} color={ACCENT}>
          <ArrowDownToLine size={16} color={ACCENT} />
        </Ring>
        <div className={styles.meta}>
          <span className={styles.title}>{t("video.downloadingTools")}</span>
          <span className={`${styles.detail} tabular`}>{percent(tools)}</span>
        </div>
        <IconButton
          label={t("video.cancel")}
          size={36}
          variant="tinted"
          tone={GREY}
          onClick={videoActions.cancelInstall}
        >
          <X size={16} />
        </IconButton>
      </div>
    );
  }

  return (
    <div className={styles.compact}>
      {draft?.info && !draft.info.entries ? (
        <span className={styles.compactThumb}>
          <Thumb src={draft.info.thumbnail} kind={draft.kind} />
        </span>
      ) : (
        <span className={styles.tile} data-tone="accent">
          {draft ? <Link2 size={20} /> : <ArrowDownToLine size={20} />}
        </span>
      )}
      <div className={styles.meta}>
        <span className={styles.title}>
          {draft
            ? (draft.info?.title ?? host(draft.url))
            : t("apps.video.name")}
        </span>
        <span className={styles.detail}>
          {draft ? t("video.clickToChoose") : t("video.hint")}
        </span>
      </div>
    </div>
  );
}

// ---------- expanded ----------

function Setup({ snap, onNotNow }: { snap: Snapshot; onNotNow?: () => void }) {
  const { t } = useTranslation();
  const tools = snap.tools;
  const ownMissing = tools.state !== "ready";
  const bytes =
    (ownMissing ? snap.packageBytes : 0) + (snap.ffmpeg ? 0 : snap.ffmpegBytes);
  const size = formatBytes(bytes);
  const downloading = tools.state === "downloading";
  const p = downloading ? tools.progress : 0;
  return (
    <div className={styles.setup}>
      <span className={styles.bigTile}>
        <ArrowDownToLine size={26} />
      </span>
      <h2 className={styles.setupTitle}>
        {tools.state === "failed"
          ? t("video.setupFailed")
          : t("video.setupTitle")}
      </h2>
      <p className={styles.setupText}>
        {tools.state === "failed"
          ? tools.error
          : t(snap.ffmpeg ? "video.setupText" : "video.setupTextFfmpeg", {
              size,
            })}
      </p>
      {downloading ? (
        <div className={styles.setupProgress}>
          <div
            className={styles.bar}
            role="progressbar"
            aria-valuenow={Math.floor(p * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className={styles.fill}
              style={{ width: `${Math.max(2, p * 100)}%` }}
            />
          </div>
          <span className={`${styles.detail} tabular`}>
            {t("video.downloadingSize", { done: formatBytes(bytes * p), size })}
          </span>
          <TextButton
            variant="tinted"
            tone={GREY}
            onClick={videoActions.cancelInstall}
          >
            {t("video.cancel")}
          </TextButton>
        </div>
      ) : (
        <div className={styles.setupActions}>
          {onNotNow && (
            <TextButton variant="tinted" tone={GREY} onClick={onNotNow}>
              {t("video.notNow")}
            </TextButton>
          )}
          <TextButton
            variant="filled"
            tone={ACCENT}
            onClick={videoActions.install}
          >
            {tools.state === "failed"
              ? t("video.retry")
              : t("video.download", { size })}
          </TextButton>
        </div>
      )}
    </div>
  );
}

const AUDIO_FORMATS: AudioFormat[] = ["mp3", "m4a"];

/** "4K", "1440p", "1080p": short enough for a chip. */
function chipLabel(h: number): string {
  return h >= 2160 ? (h > 2160 ? `${h}p` : "4K") : `${h}p`;
}

interface ChipProps {
  on: boolean;
  label: string;
  onPick: () => void;
}

function Chip({ on, label, onPick }: ChipProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      className={`${styles.chip} tabular`}
      onClick={(e) => {
        e.stopPropagation();
        onPick();
      }}
    >
      {label}
    </button>
  );
}

/**
 * What to download, as chips like the Converter's formats: the video's
 * resolutions (MP4) and the two audio formats. One choice across both rows.
 */
function FormatChips({ draft }: { draft: Draft }) {
  const { t } = useTranslation();
  const info = draft.info!;
  const playlist = !!info.entries;
  const heights = heightsFor(info);
  const height = chosenHeight(draft);
  // Pages with sound only (SoundCloud) offer the audio row alone.
  const audioOnly = !playlist && heights.length === 0;
  const video = draft.kind === "video" && !audioOnly;
  return (
    <div
      className={styles.groups}
      role="radiogroup"
      aria-label={t("video.format")}
    >
      {!audioOnly && (
        <div className={styles.group}>
          <span className={styles.groupLabel}>{t("video.kinds.video")}</span>
          <div className={styles.chips}>
            {playlist && (
              <Chip
                on={video && height === null}
                label={t("video.best")}
                onPick={() =>
                  videoActions.set({ kind: "video", quality: "best" })
                }
              />
            )}
            {heights.map((h, i) => (
              <Chip
                key={h}
                // The best a single video has is also "best": it stays picked
                // when the next video has more.
                on={
                  video &&
                  (height === h || (!playlist && height === null && i === 0))
                }
                label={chipLabel(h)}
                onPick={() =>
                  videoActions.set({
                    kind: "video",
                    quality: !playlist && i === 0 ? "best" : h,
                  })
                }
              />
            ))}
          </div>
        </div>
      )}
      <div className={styles.group}>
        <span className={styles.groupLabel}>{t("video.kinds.audio")}</span>
        <div className={styles.chips}>
          {AUDIO_FORMATS.map((f) => (
            <Chip
              key={f}
              on={!video && draft.audioFormat === f}
              label={f.toUpperCase()}
              onPick={() => videoActions.set({ kind: "audio", audioFormat: f })}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** What will be saved (size and type) and Download. */
function Footer({ draft, count }: { draft: Draft; count: number }) {
  const { t } = useTranslation();
  const info = draft.info;
  const playlist = !!info?.entries;
  const audio =
    draft.kind === "audio" ||
    (!!info && !playlist && info.qualities.length === 0);
  const size = estimate(draft);
  const h = audio
    ? null
    : (chosenHeight(draft) ??
      (playlist ? null : (heightsFor(info)[0] ?? null)));
  const parts = info
    ? [
        size ? `≈ ${formatBytes(size)}` : null,
        audio
          ? draft.audioFormat.toUpperCase()
          : h
            ? `${heightLabel(h)} · MP4`
            : `${t("video.best")} · MP4`,
      ]
    : [];
  return (
    <div className={styles.footer}>
      <span className={`${styles.detail} ${styles.summaryLine} tabular`}>
        {parts.filter(Boolean).join(" · ")}
      </span>
      <TextButton
        variant="filled"
        tone={ACCENT}
        disabled={!info || count === 0}
        onClick={() => videoActions.download()}
      >
        {playlist
          ? t("video.downloadCount", { count })
          : t("video.downloadOne")}
      </TextButton>
    </div>
  );
}

function Playlist({ draft }: { draft: Draft }) {
  const { t } = useTranslation();
  const entries = draft.info!.entries!;
  const focus = draft.info!.focus;
  const all = draft.selected.length === entries.length && entries.length > 0;
  const onlyFocus =
    !!focus && draft.selected.length === 1 && draft.selected[0] === focus;
  // The video the link was copied from may be far down the list.
  const focusRow = useRef<HTMLLIElement>(null);
  useEffect(() => {
    focusRow.current?.scrollIntoView({ block: "nearest" });
  }, [focus]);
  return (
    <div className={styles.playlist}>
      <div className={styles.playlistHead}>
        <button
          type="button"
          className={styles.entry}
          data-head
          aria-pressed={all}
          onClick={(e) => {
            e.stopPropagation();
            videoActions.toggleAll();
          }}
        >
          <span
            className={styles.check}
            data-on={all}
            data-some={!all && draft.selected.length > 0}
          >
            {all ? (
              <Check size={12} strokeWidth={3} />
            ) : draft.selected.length > 0 ? (
              <span className={styles.dash} />
            ) : null}
          </span>
          <span className={styles.entryTitle}>
            {t("video.selected", {
              count: draft.selected.length,
              total: entries.length,
            })}
          </span>
        </button>
        {focus && (
          <TextButton
            variant="plain"
            tone={ACCENT}
            onClick={
              onlyFocus ? videoActions.toggleAll : videoActions.onlyFocus
            }
          >
            {onlyFocus ? t("video.wholePlaylist") : t("video.onlyThis")}
          </TextButton>
        )}
      </div>
      <ul className={styles.entries}>
        {entries.map((entry, i) => {
          const on = draft.selected.includes(entry.url);
          const here = entry.url === focus;
          return (
            <li key={entry.url + i} ref={here ? focusRow : undefined}>
              <button
                type="button"
                className={styles.entry}
                role="checkbox"
                aria-checked={on}
                onClick={(e) => {
                  e.stopPropagation();
                  videoActions.toggle(entry.url);
                }}
              >
                <span className={styles.check} data-on={on}>
                  {on && <Check size={12} strokeWidth={3} />}
                </span>
                <span className={styles.entryTitle} data-here={here}>
                  {entry.title ?? entry.url}
                </span>
                {here && (
                  <span className={styles.here}>{t("video.thisVideo")}</span>
                )}
                {entry.duration != null && (
                  <span className={`${styles.entryTime} tabular`}>
                    {formatClock(entry.duration)}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Chooser({ draft }: { draft: Draft }) {
  const { t } = useTranslation();
  const info = draft.info;
  const close = (
    <span className={styles.close}>
      <IconButton
        label={t("video.closeLink")}
        size={30}
        variant="tinted"
        tone={GREY}
        onClick={videoActions.close}
      >
        <X size={15} />
      </IconButton>
    </span>
  );

  if (!info) {
    return (
      <div className={styles.chooser}>
        <div className={styles.summary}>
          <span
            className={styles.tile}
            data-tone={draft.error ? "stop" : "accent"}
            data-size="small"
          >
            {draft.error ? <CircleAlert size={17} /> : <Link2 size={17} />}
          </span>
          <div className={styles.meta}>
            <span className={styles.title}>{host(draft.url)}</span>
            <span className={styles.detail}>{draft.url}</span>
          </div>
          {close}
        </div>
        <div className={styles.middle}>
          {draft.error ? (
            <div className={styles.note}>
              <p className={styles.errorText}>
                {t("video.readFailed", { error: draft.error })}
              </p>
              <TextButton
                variant="tinted"
                tone={GREY}
                onClick={videoActions.retry}
              >
                {t("video.retry")}
              </TextButton>
            </div>
          ) : (
            <div className={styles.note}>
              <div className={styles.reading}>
                <div className={styles.bar} data-indeterminate="true">
                  <div className={styles.fill} />
                </div>
              </div>
              <p className={styles.noteText}>{t("video.reading")}</p>
            </div>
          )}
        </div>
        <Footer draft={draft} count={0} />
      </div>
    );
  }

  if (info.entries) {
    return (
      <div className={styles.chooser}>
        <div className={styles.summary}>
          <span className={styles.tile} data-tone="accent" data-size="small">
            <ListVideo size={17} />
          </span>
          <div className={styles.meta}>
            <span className={styles.title}>
              {info.title ?? t("video.playlist")}
            </span>
            <span className={styles.detail}>
              {[
                t("video.videos", { count: info.entries.length }),
                info.uploader,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          {close}
        </div>
        <div className={styles.middle}>
          <FormatChips draft={draft} />
          {info.entries.length ? (
            <Playlist draft={draft} />
          ) : (
            <p className={styles.noteText}>{t("video.emptyPlaylist")}</p>
          )}
        </div>
        <Footer draft={draft} count={draft.selected.length} />
      </div>
    );
  }

  return (
    <div className={styles.chooser}>
      <div className={styles.summary}>
        <Thumb
          src={info.thumbnail}
          kind={draft.kind}
          className={styles.summaryThumb}
        />
        <div className={styles.meta}>
          <span className={styles.summaryTitle}>
            {info.title ?? t("video.untitled")}
          </span>
          <span className={`${styles.detail} tabular`}>
            {[
              siteName(info.site),
              info.uploader,
              info.duration ? formatClock(info.duration) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </div>
        {close}
      </div>
      <div className={styles.middle}>
        <FormatChips draft={draft} />
      </div>
      <Footer draft={draft} count={1} />
    </div>
  );
}

/** A link field with Paste: Paste reads the clipboard, the field takes typing and Enter. */
function LinkBar() {
  const { t } = useTranslation();
  const island = useIsland();
  const [text, setText] = useState("");
  const [nothing, setNothing] = useState(false);
  const submit = () => {
    const url = text.trim();
    if (/^https?:\/\/\S+\.\S+$/i.test(url)) {
      setText("");
      videoActions.open(url);
    }
  };
  return (
    <div className={styles.linkBar}>
      <label className={styles.field}>
        <Link2 size={15} className={styles.fieldIcon} />
        <input
          className={styles.input}
          value={text}
          placeholder={nothing ? t("video.noLink") : t("video.placeholder")}
          spellCheck={false}
          aria-label={t("video.placeholder")}
          onClick={(e) => e.stopPropagation()}
          onFocus={() => island.setTyping(true)}
          onBlur={() => island.setTyping(false)}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
        />
      </label>
      <TextButton
        variant="filled"
        tone={ACCENT}
        onClick={async () => {
          if (text.trim()) return submit();
          setNothing(!(await videoActions.paste()));
        }}
      >
        <span className={styles.paste}>
          <ClipboardPaste size={14} />
          {text.trim() ? t("video.go") : t("video.paste")}
        </span>
      </TextButton>
    </div>
  );
}

function JobRow({ job }: { job: Job }) {
  const { t } = useTranslation();
  const detail = useJobDetail();
  const active = job.status === "running" || job.status === "queued";
  return (
    <li className={styles.job} data-status={job.status}>
      <Thumb
        src={job.thumbnail}
        kind={job.options.kind}
        className={styles.jobThumb}
      />
      <div className={styles.meta}>
        <span className={styles.jobName}>{job.title}</span>
        {job.status === "running" ? (
          <div className={styles.jobProgress}>
            <div
              className={styles.bar}
              data-indeterminate={job.progress === null || job.finishing}
            >
              <div
                className={styles.fill}
                style={{ width: `${Math.max(2, (job.progress ?? 0) * 100)}%` }}
              />
            </div>
            <span className={`${styles.detail} tabular`}>{detail(job)}</span>
          </div>
        ) : (
          <span className={`${styles.detail} tabular`}>{detail(job)}</span>
        )}
      </div>
      {active ? (
        <IconButton
          label={t("video.cancel")}
          size={30}
          variant="tinted"
          tone={GREY}
          onClick={() => videoActions.cancel(job.id)}
        >
          <X size={14} />
        </IconButton>
      ) : job.status === "done" && job.output ? (
        <>
          <TextButton
            variant="tinted"
            tone={ACCENT}
            onClick={() => videoActions.openFile(job.output!)}
          >
            {t("video.open")}
          </TextButton>
          <IconButton
            label={t("video.showInFolder")}
            size={30}
            variant="tinted"
            tone={GREY}
            onClick={() => videoActions.reveal(job.output!)}
          >
            <FolderOpen size={14} />
          </IconButton>
        </>
      ) : null}
    </li>
  );
}

function ToolsLine({ snap }: { snap: Snapshot }) {
  const { t } = useTranslation();
  const packaged = usePackaged();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const run = (task: () => Promise<unknown>) => {
    setBusy(true);
    setNote(null);
    task()
      .catch(() => setNote(t("video.checkFailed")))
      .finally(() => setBusy(false));
  };
  if (!isReady(snap)) {
    return <p className={styles.toolsLine}>{t("video.toolsMissing")}</p>;
  }
  // The Store build's tools come with the package and update with it.
  if (packaged) {
    return <p className={styles.toolsLine}>{t("video.toolsReady", { version: snap.ytDlpVersion ?? "?" })}</p>;
  }
  return (
    <p className={styles.toolsLine}>
      {note ?? t("video.toolsReady", { version: snap.ytDlpVersion ?? "?" })}
      <TextButton
        variant="plain"
        tone={GREY}
        disabled={busy}
        onClick={() =>
          run(async () => {
            const v = await videoActions.update();
            setNote(
              v ? t("video.updated", { version: v }) : t("video.current"),
            );
          })
        }
      >
        {t("video.check")}
      </TextButton>
      <TextButton
        variant="plain"
        tone={GREY}
        disabled={busy}
        onClick={() => run(videoActions.uninstall)}
      >
        {t("video.remove")}
      </TextButton>
    </p>
  );
}

function Home({ snap }: { snap: Snapshot }) {
  const { t } = useTranslation();
  const finished = snap.jobs.some(
    (j) => j.status !== "running" && j.status !== "queued",
  );
  let body: ReactNode;
  if (snap.jobs.length) {
    body = (
      <>
        <div className={styles.jobsHead}>
          <span className={styles.groupLabel}>{t("video.downloads")}</span>
          {finished && (
            <TextButton
              variant="plain"
              tone={GREY}
              onClick={videoActions.clear}
            >
              {t("video.clear")}
            </TextButton>
          )}
        </div>
        <ul className={styles.jobList}>
          {[...snap.jobs].reverse().map((job) => (
            <JobRow key={job.id} job={job} />
          ))}
        </ul>
      </>
    );
  } else {
    body = (
      <div className={styles.empty}>
        <p className={styles.setupText}>{t("video.emptyText")}</p>
        <ToolsLine snap={snap} />
      </div>
    );
  }
  return (
    <div className={styles.home}>
      <LinkBar />
      {body}
    </div>
  );
}

function Expanded() {
  const snap = useVideo();
  const draft = useDraft();
  if (draft) {
    return isReady(snap) ? (
      <Chooser draft={draft} />
    ) : (
      <Setup snap={snap} onNotNow={videoActions.close} />
    );
  }
  if (snap.tools.state === "downloading") return <Setup snap={snap} />;
  return <Home snap={snap} />;
}

/** Downloading: like the Converter (above a working Claude session, below lyrics in the pill). */
const RUNNING: Activity = { priority: 52 };
/** A link waiting for a choice. */
const WAITING: Activity = { priority: 45 };

function VideoIcon({ size = 16, className }: IconProps) {
  return <ArrowDownToLine size={size} className={className} />;
}

export const videoApp: DuriApp = {
  id: "video",
  nameKey: "apps.video.name",
  descriptionKey: "apps.video.description",
  Icon: VideoIcon,
  accent: ACCENT,
  start: startVideo,
  useActivity() {
    const snap = useVideo();
    const fresh = useFresh();
    const draft = useDraft();
    const active =
      snap.tools.state === "downloading" ||
      snap.jobs.some((j) => j.status === "running" || j.status === "queued");
    const freshKey = fresh.join(",");
    const hasDraft = !!draft;
    return useMemo<Activity | null>(
      () =>
        freshKey
          ? { priority: 70, alert: true, key: freshKey }
          : active
            ? RUNNING
            : hasDraft
              ? WAITING
              : null,
      [freshKey, active, hasDraft],
    );
  },
  Pill,
  pillWidth: 150,
  pillSide: 58,
  Minimal,
  Compact,
  compactSize: { w: 400, h: 72 },
  Expanded,
  DropLink: Drop,
  dropLinkSize: { w: 372, h: 84 },
  onDropLink: (link) => videoActions.open(link),
};
