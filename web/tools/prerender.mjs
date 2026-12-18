// Writes every page as plain HTML, in English, so it reads without JavaScript; main.tsx turns it into the visitor's language.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { pages, render } = await import(pathToFileURL(join(root, ".ssr/server.js")).href);
const template = readFileSync(join(root, "dist/index.html"), "utf8");
for (const path of pages) {
  const { head, html } = render(path);
  const file = join(root, "dist", path, "index.html");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, template.replace("<!--head-->", () => head).replace("<!--app-->", () => html));
  console.log("page", `/duri/${path}`);
}
rmSync(join(root, ".ssr"), { recursive: true, force: true });
