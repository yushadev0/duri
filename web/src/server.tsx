import { StrictMode } from "react";
import { renderToString } from "react-dom/server";
import { App, metaOf } from "./App";
import en from "./i18n/en.json";
import { HOME } from "./lib/links";

const SITE = "https://yusa.app";
export const pages = ["", "privacy/", "support/"];

const escape = (text: string) => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

export function render(path: string) {
  const meta = metaOf(path, en);
  const title = escape(meta.title);
  const description = escape(meta.description);
  const url = SITE + HOME;
  const head = [
    `<title>${title}</title>`,
    `<meta name="description" content="${description}" />`,
    `<link rel="canonical" href="${url}${path}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${url}${path}" />`,
    `<meta property="og:image" content="${url}share.jpg" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
  ].join("\n    ");
  const html = renderToString(
    <StrictMode>
      <App path={path} />
    </StrictMode>,
  );
  return { head, html };
}
