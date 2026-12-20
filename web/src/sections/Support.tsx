import { Paperclip, X } from "lucide-react";
import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { useContent } from "../i18n";
import { ACCEPT, allowed, MAX_BYTES, MAX_FILES, send, TOPICS, type SendError } from "../lib/contact";
import { LINKS } from "../lib/links";
import s from "./support.module.css";

type Errors = Partial<Record<"email" | "message" | "files" | "form", SendError>>;
const FIELD: Record<SendError, keyof Errors> = { email: "email", message: "message", size: "files", type: "files", count: "files", busy: "form", mail: "form" };

export function Support() {
  const content = useContent();
  const t = content.support;
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Errors>({});
  /** How much has gone, 0 to 1, while sending. */
  const [progress, setProgress] = useState<number | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const thanks = useRef<HTMLHeadingElement>(null);
  const sending = progress !== null;

  useEffect(() => {
    if (sentTo) thanks.current?.focus();
  }, [sentTo]);

  const size = (bytes: number) => {
    const mb = bytes / 1024 / 1024;
    return mb < 0.1 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${mb.toLocaleString(content.lang, { maximumFractionDigits: 1 })} MB`;
  };
  const clear = (key: keyof Errors) => errors[key] && setErrors({ ...errors, [key]: undefined });

  const add = (list: FileList | null) => {
    if (!list?.length || sending) return;
    const next = [...files, ...list];
    const problem: SendError | undefined = [...list].some((f) => !allowed(f.name)) ? "type" : next.length > MAX_FILES ? "count" : next.reduce((sum, f) => sum + f.size, 0) > MAX_BYTES ? "size" : undefined;
    setErrors({ ...errors, files: problem });
    if (!problem) setFiles(next);
  };

  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    add(e.dataTransfer.files);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending || !form.current) return;
    const data = new FormData(form.current);
    const email = String(data.get("email")).trim();
    const found: Errors = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) found.email = "email";
    if (!String(data.get("message")).trim()) found.message = "message";
    setErrors(found);
    const first = found.email ? "email" : found.message ? "message" : null;
    if (first) return form.current.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
    data.set("lang", content.lang);
    for (const file of files) data.append("files", file);
    setProgress(0);
    const error = await send(data, setProgress);
    setProgress(null);
    if (error) setErrors({ [FIELD[error]]: error });
    else setSentTo(email);
  };

  if (sentTo)
    return (
      <section className={`wrap ${s.page}`}>
        <h1 ref={thanks} tabIndex={-1}>
          {t.sent.title}
        </h1>
        <p className="lead">{t.sent.text.replace("{{email}}", sentTo)}</p>
        <button
          type="button"
          className={`button ${s.again}`}
          onClick={() => {
            setFiles([]);
            setSentTo(null);
          }}
        >
          {t.sent.again}
        </button>
      </section>
    );

  const problem = (key: keyof Errors) =>
    errors[key] && (
      <p className={s.error} id={`${key}-error`} role="alert">
        {t.errors[errors[key]]}
      </p>
    );
  return (
    <section className={`wrap ${s.page}`}>
      <h1>{t.title}</h1>
      <p className="lead">{t.lead}</p>
      <noscript>
        <p>
          <a href={LINKS.issues}>{t.noscript}</a>
        </p>
      </noscript>
      <form ref={form} className={s.form} onSubmit={submit} noValidate>
        <fieldset className={s.topics} disabled={sending}>
          <legend>{t.topic}</legend>
          {TOPICS.map((topic, i) => (
            <label key={topic}>
              <input type="radio" name="topic" value={topic} defaultChecked={i === 0} />
              <span>{t.topics[topic]}</span>
            </label>
          ))}
        </fieldset>

        <div className={s.pair}>
          <div>
            <label htmlFor="email">{t.email}</label>
            <input id="email" name="email" type="email" autoComplete="email" maxLength={254} required readOnly={sending} aria-invalid={!!errors.email} aria-describedby={errors.email && "email-error"} onChange={() => clear("email")} />
            {problem("email")}
          </div>
          <div>
            <label htmlFor="name">
              {t.name} <small>{t.optional}</small>
            </label>
            <input id="name" name="name" autoComplete="name" maxLength={80} readOnly={sending} />
          </div>
        </div>

        <div>
          <label htmlFor="message">{t.message}</label>
          <textarea id="message" name="message" rows={7} maxLength={5000} required readOnly={sending} aria-invalid={!!errors.message} aria-describedby={errors.message ? "message-error message-hint" : "message-hint"} onChange={() => clear("message")} />
          {problem("message")}
          <p className={s.hint} id="message-hint">
            {t.messageHint}
          </p>
        </div>

        <div
          className={s.files}
          data-over={over || undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={drop}
        >
          <button type="button" className={s.attach} disabled={sending} aria-describedby={errors.files ? "files-error files-hint" : "files-hint"} onClick={() => picker.current?.click()}>
            <Paperclip size={18} aria-hidden />
            {t.attach}
          </button>
          <input
            ref={picker}
            type="file"
            multiple
            hidden
            accept={ACCEPT}
            onChange={(e) => {
              add(e.target.files);
              e.target.value = "";
            }}
          />
          <p className={s.hint} id="files-hint">
            {t.filesHint}
          </p>
          {problem("files")}
          {files.length > 0 && (
            <ul>
              {files.map((file, i) => (
                <li key={`${i}-${file.name}`}>
                  <span>{file.name}</span>
                  <small>{size(file.size)}</small>
                  <button type="button" disabled={sending} aria-label={t.remove.replace("{{name}}", file.name)} onClick={() => setFiles(files.filter((_, n) => n !== i))}>
                    <X size={18} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <input className={s.trap} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />

        <div className={s.end}>
          {problem("form")}
          <button type="submit" className="button" aria-disabled={sending}>
            {!sending ? t.send : files.length && progress < 1 ? `${t.sending} ${Math.round(progress * 100)}%` : t.sending}
          </button>
          <p className={s.hint}>{t.privacy}</p>
        </div>
      </form>
      <p className={s.public}>
        {t.public} <a href={LINKS.issues}>{t.publicLink}</a>
      </p>
    </section>
  );
}
