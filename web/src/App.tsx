import privacyEn from "../../docs/PRIVACY.md";
import privacyTr from "../../docs/PRIVACY.tr.md";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import s from "./app.module.css";
import { setLanguage, useContent, type Content, type Lang } from "./i18n";
import { HOME, LINKS, PRIVACY, SUPPORT } from "./lib/links";
import { Features } from "./sections/Features";
import { Hero } from "./sections/Hero";
import { Idle } from "./sections/Idle";
import { Mobile } from "./sections/Mobile";
import { Support } from "./sections/Support";

const icon = `${HOME}icon.svg`;

function Facts() {
  return <small>{useTranslation().t("hero.facts", { version: __VERSION__ })}</small>;
}

/** Beside the island on the first screen, then a bar of its own. */
function Nav({ page }: { page: string }) {
  const t = useContent();
  const home = HOME;
  const other: Lang = t.lang === "tr" ? "en" : "tr";
  return (
    <nav className={s.nav} data-solid={page !== "" || undefined}>
      <a className={s.brand} href={page ? home : "#top"} aria-label={t.nav.home}>
        <img src={icon} alt="" width={30} height={30} />
        Duri
      </a>
      <span className={s.links}>
        <a className={s.wide} href={`${page ? home : ""}#features`}>
          {t.nav.features}
        </a>
        <a className={s.wide} href={`${page ? home : ""}#mobile`}>
          {t.nav.mobile}
        </a>
        <button type="button" lang={other} onClick={() => setLanguage(other)}>
          {t.nav.other}
        </button>
        <a className={`button small ${s.get}`} href={`${page ? home : ""}#download`}>
          {t.nav.download}
        </a>
      </span>
    </nav>
  );
}

function More() {
  const t = useContent();
  return (
    <section className={`wrap ${s.more}`}>
      <h2>{t.more.title}</h2>
      <dl>
        {t.more.items.map(([name, text]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Get() {
  const t = useContent();
  const g = t.get.signing;
  return (
    <section className={`wrap ${s.getIt}`} id="download">
      <img src={icon} alt="" width={104} height={104} loading="lazy" />
      <h2>{t.get.title}</h2>
      <a className="button" href={LINKS.installer}>
        {t.hero.download}
      </a>
      <Facts />
      <ol>
        {t.get.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <p>{t.get.updates}</p>
      <div className={s.signing} id="signing">
        <h3>{g.title}</h3>
        <p>
          {g.by} <a href="https://signpath.io">SignPath.io</a>, {g.cert}{" "}
          <a href="https://signpath.org">SignPath Foundation</a>.
        </p>
        <p>
          {g.team} <a href="https://github.com/yushadev0">yushadev0</a>
        </p>
        <p>
          {g.privacy} <a href={PRIVACY}>{t.footer.privacy}</a>
        </p>
      </div>
    </section>
  );
}

function Footer() {
  const t = useContent();
  const f = t.footer;
  return (
    <footer className={s.footer}>
      <div className="wrap">
        <span>
          <a href={PRIVACY}>{f.privacy}</a>
          <a href={SUPPORT}>{f.support}</a>
          <a href={LINKS.source}>{f.source}</a>
          <a href={LINKS.releases}>{f.releases}</a>
          <a href={LINKS.license}>{f.license}</a>
        </span>
        <p>{f.note}</p>
      </div>
    </footer>
  );
}

export const pageOf = (path: string) => (path.startsWith("privacy") ? "privacy/" : path.startsWith("support") ? "support/" : "");

/** The browser's title and the search engines' description. */
export function metaOf(page: string, { meta }: Pick<Content, "meta">) {
  if (page === "privacy/") return { title: meta.privacy, description: meta.privacy };
  if (page === "support/") return { title: meta.support, description: meta.supportDescription };
  return { title: meta.title, description: meta.description };
}

/** `path` is what follows /duri/. */
export function App({ path }: { path: string }) {
  const t = useContent();
  const page = pageOf(path);
  useEffect(() => {
    document.documentElement.lang = t.lang;
    const { title, description } = metaOf(page, t);
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute("content", description);
    document.documentElement.classList.remove("wait");
  }, [t, page]);
  return (
    <>
      <a className={s.skip} href="#main">
        {t.nav.skip}
      </a>
      <Nav page={page} />
      <main id="main">
        {page === "support/" ? (
          <Support />
        ) : page ? (
          <article className={`wrap ${s.article}`} dangerouslySetInnerHTML={{ __html: t.lang === "tr" ? privacyTr : privacyEn }} />
        ) : (
          <>
            <Hero />
            <Features />
            <Idle />
            <Mobile />
            <More />
            <Get />
          </>
        )}
      </main>
      <Footer />
    </>
  );
}
