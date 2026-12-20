import { ArrowDownToLine, ArrowUpFromLine, Check, CircleAlert, FolderOpen, Smartphone, X } from "lucide-react";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { IconButton, TextButton } from "../../components/Button";
import { Ring } from "../../components/Ring";
import type { Activity, DropTarget, DuriApp, IconProps } from "../types";
import { formatBytes, formatClock } from "../video/store";
import styles from "./files.module.css";
import { filesActions, isActive, secondsLeft, startFiles, useFresh, useRefused, useTransfers, type Snapshot, type Transfer } from "./store";

const ACCENT = "var(--accent-files)";
const GREY = "var(--island-fg)";
/** More places to drop than this don't fit the island. */
const MAX_PHONES = 2;

const percent = (t: Transfer) => `${t.size ? Math.floor((t.done / t.size) * 100) : 100}%`;
const progress = (t: Transfer) => (t.size ? t.done / t.size : 1);
const Direction = ({ t, ...props }: { t: Transfer; size: number; color?: string }) => (t.incoming ? <ArrowDownToLine {...props} /> : <ArrowUpFromLine {...props} />);

/** The one the island talks about: running, else next in line. */
const current = ({ transfers, phones }: Snapshot) => transfers.find((t) => t.status === "running") ?? transfers.find((t) => isActive(t, phones));

function useFreshTransfers(): Transfer[] {
  const { transfers } = useTransfers();
  const ids = useFresh();
  return transfers.filter((t) => ids.includes(t.id));
}

const REASONS = ["noSpace", "corrupt", "missing", "changed", "disk"];

function useDetail() {
  const { t } = useTranslation();
  return (f: Transfer): string => {
    switch (f.status) {
      case "running": {
        const left = secondsLeft(f);
        return [percent(f), f.speed > 0 ? `${formatBytes(f.speed)}/s` : null, left !== null ? t("video.left", { time: formatClock(left) }) : null].filter(Boolean).join(" · ");
      }
      case "failed":
        return t(`files.errors.${f.error && REASONS.includes(f.error) ? f.error : "other"}`);
      case "done":
        return `${t(f.incoming ? "files.from" : "files.sentTo", { name: f.phone })} · ${formatBytes(f.size)}`;
      default:
        return t(`files.${f.status}`);
    }
  };
}

function Pill() {
  const snap = useTransfers();
  const fresh = useFreshTransfers();
  const t = current(snap);
  const failed = fresh.length > 0 && fresh.every((f) => f.status === "failed");
  return (
    <div className={styles.pill}>
      <Ring progress={t ? progress(t) : fresh.length ? 1 : 0} size={20} color={ACCENT}>
        {t ? <Direction t={t} size={10} color={ACCENT} /> : <Smartphone size={10} color={ACCENT} />}
      </Ring>
      <span className={`${styles.pillText} tabular`}>{t ? percent(t) : failed ? <X size={15} color="var(--accent-stop)" /> : fresh.length ? <Check size={16} /> : null}</span>
    </div>
  );
}

function Minimal() {
  const t = current(useTransfers());
  return (
    <Ring progress={t ? progress(t) : 0} size={22} color={ACCENT}>
      {t ? <Direction t={t} size={11} color={ACCENT} /> : <Smartphone size={11} color={ACCENT} />}
    </Ring>
  );
}

function Compact() {
  const { t } = useTranslation();
  const snap = useTransfers();
  const fresh = useFreshTransfers();
  const detail = useDetail();
  const f = current(snap);

  if (!f && fresh.length) {
    const done = fresh.filter((x) => x.status === "done");
    const first = done[0] ?? fresh[0];
    const path = done.find((x) => x.incoming)?.path;
    const act = (run: (path: string) => Promise<unknown>) => () => {
      if (path) run(path).catch(() => {});
      filesActions.dismissFresh();
    };
    return (
      <div className={styles.compact} role="status">
        <span className={styles.tile} data-tone={done.length ? undefined : "stop"}>
          {done.length ? <Check size={20} /> : <CircleAlert size={20} />}
        </span>
        <div className={styles.meta}>
          <span className={styles.title}>{fresh.length === 1 ? first.name : t(done.length ? "files.many" : "files.manyFailed", { count: done.length || fresh.length })}</span>
          <span className={styles.detail}>{fresh.length === 1 || !done.length ? detail(first) : t(first.incoming ? "files.from" : "files.sentTo", { name: first.phone })}</span>
        </div>
        {path ? (
          <>
            <IconButton label={t("files.showInFolder")} size={36} variant="tinted" tone={GREY} onClick={act(filesActions.reveal)}>
              <FolderOpen size={16} />
            </IconButton>
            {done.length === 1 && (
              <TextButton variant="filled" tone={ACCENT} onClick={act(filesActions.open)}>
                {t("files.open")}
              </TextButton>
            )}
          </>
        ) : (
          <TextButton variant="tinted" tone={GREY} onClick={filesActions.dismissFresh}>
            {t("files.close")}
          </TextButton>
        )}
      </div>
    );
  }

  if (f) {
    const more = snap.transfers.filter((x) => isActive(x, snap.phones)).length - 1;
    return (
      <div className={styles.compact}>
        <Ring progress={progress(f)} size={44} stroke={4} color={ACCENT}>
          <Direction t={f} size={16} color={ACCENT} />
        </Ring>
        <div className={styles.meta}>
          <span className={styles.title}>{f.name}</span>
          <span className={`${styles.detail} tabular`}>{[detail(f), more > 0 ? t("files.more", { count: more }) : null].filter(Boolean).join(" · ")}</span>
        </div>
        <IconButton label={t("files.cancel")} size={36} variant="tinted" tone={GREY} onClick={() => filesActions.cancel(f.id)}>
          <X size={16} />
        </IconButton>
      </div>
    );
  }

  return (
    <div className={styles.compact}>
      <span className={styles.tile}>
        <Smartphone size={20} />
      </span>
      <div className={styles.meta}>
        <span className={styles.title}>{t("apps.files.name")}</span>
        <span className={styles.detail}>{t(snap.phones.length ? "files.hint" : "files.noPhone")}</span>
      </div>
    </div>
  );
}

function Row({ f }: { f: Transfer }) {
  const { t } = useTranslation();
  const detail = useDetail();
  const path = f.status === "done" ? f.path : null;
  const over = f.status === "done" || f.status === "failed" || f.status === "cancelled";
  return (
    <li className={styles.row} data-status={f.status}>
      <span className={styles.tile} data-size="small" data-tone={f.status === "failed" ? "stop" : undefined}>
        {f.status === "failed" ? <CircleAlert size={16} /> : <Direction t={f} size={16} />}
      </span>
      <div className={styles.meta}>
        <span className={styles.name}>{f.name}</span>
        {f.status === "running" && (
          <div className={styles.bar}>
            <div className={styles.fill} style={{ width: `${Math.max(2, progress(f) * 100)}%` }} />
          </div>
        )}
        <span className={`${styles.detail} tabular`}>{detail(f)}</span>
      </div>
      {!over && (
        <IconButton label={t("files.cancel")} size={30} variant="tinted" tone={GREY} onClick={() => filesActions.cancel(f.id)}>
          <X size={14} />
        </IconButton>
      )}
      {path && f.incoming && (
        <TextButton variant="tinted" tone={ACCENT} onClick={() => filesActions.open(path).catch(() => {})}>
          {t("files.open")}
        </TextButton>
      )}
      {path && (
        <IconButton label={t("files.showInFolder")} size={30} variant="tinted" tone={GREY} onClick={() => filesActions.reveal(path).catch(() => {})}>
          <FolderOpen size={14} />
        </IconButton>
      )}
    </li>
  );
}

function Expanded() {
  const { t } = useTranslation();
  const { transfers, phones } = useTransfers();
  const refused = useRefused();
  const note = refused ? (
    <p className={styles.note} role="status">
      {t("files.refused")}
    </p>
  ) : null;
  if (!transfers.length) {
    return (
      <div className={styles.empty}>
        <span className={styles.bigTile}>
          <Smartphone size={26} />
        </span>
        <h2 className={styles.emptyTitle}>{t("files.emptyTitle")}</h2>
        {note ?? <p className={styles.emptyText}>{t(phones.length ? "files.emptyText" : "files.emptyNoPhone")}</p>}
      </div>
    );
  }
  const open = transfers.some((x) => !["done", "failed", "cancelled"].includes(x.status));
  return (
    <div className={styles.home}>
      <div className={styles.head}>
        <span className={styles.group}>{phones.length ? phones.map((p) => p.name).join(", ") : t("files.noPhone")}</span>
        {(!open || transfers.length > 1) && (
          <TextButton variant="plain" tone={GREY} onClick={filesActions.clear}>
            {t("files.clear")}
          </TextButton>
        )}
      </div>
      {note}
      <ul className={styles.list}>
        {[...transfers].reverse().map((f) => (
          <Row key={f.id} f={f} />
        ))}
      </ul>
    </div>
  );
}

const RUNNING: Activity = { priority: 53 };
const FilesIcon = ({ size = 16, className }: IconProps) => <Smartphone size={size} className={className} />;

export const filesApp: DuriApp = {
  id: "files",
  nameKey: "apps.files.name",
  descriptionKey: "apps.files.description",
  Icon: FilesIcon,
  accent: ACCENT,
  start: startFiles,
  useActivity() {
    const snap = useTransfers();
    const active = !!current(snap);
    const key = useFresh().join(",");
    return useMemo<Activity | null>(() => (key ? { priority: 70, alert: true, key } : active ? RUNNING : null), [key, active]);
  },
  Pill,
  pillWidth: 150,
  pillSide: 58,
  Minimal,
  Compact,
  compactSize: { w: 400, h: 72 },
  Expanded,
  useDropTargets() {
    const { t } = useTranslation();
    const { phones } = useTransfers();
    // A new list arrives with every bit of progress; the phones rarely change.
    const key = JSON.stringify(phones.slice(0, MAX_PHONES));
    return useMemo<DropTarget[]>(
      () =>
        (JSON.parse(key) as typeof phones).map((p) => ({
          key: p.id,
          label: t("files.dropSend", { name: p.name }),
          accent: ACCENT,
          Icon: FilesIcon,
          onDrop: (paths) => void filesActions.send(p.id, paths),
        })),
      [key, t],
    );
  },
};
