import { readFileSync } from "node:fs";
import react from "@vitejs/plugin-react";
import { marked } from "marked";
import { defineConfig, type Plugin } from "vite";

const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };

/** The privacy policy is written once, in docs/: `import html from "….md"` gives it as HTML. */
const markdown: Plugin = {
  name: "duri-markdown",
  enforce: "pre",
  load(id) {
    if (!id.endsWith(".md")) return null;
    const html = marked.parse(readFileSync(id, "utf8"), { async: false }).replace(/href="PRIVACY(\.tr)?\.md"/g, (_, tr) => `href="/duri/privacy/?lang=${tr ? "tr" : "en"}"`);
    return `export default ${JSON.stringify(html)}`;
  },
};

// Served from yusa.app/duri/. Each page is also written as plain HTML (tools/prerender.mjs).
export default defineConfig({
  base: "/duri/",
  plugins: [markdown, react()],
  define: { __VERSION__: JSON.stringify(version) },
  server: { port: 5180, strictPort: true, proxy: { "/duri/api": "http://127.0.0.1:8055" }, fs: { allow: [".."] } },
  preview: { port: 5181, strictPort: true },
});
