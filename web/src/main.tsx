import { StrictMode } from "react";
import { createRoot, hydrateRoot } from "react-dom/client";
import "./global.css";
import { App } from "./App";
import i18n, { WRITTEN } from "./i18n";

const root = document.getElementById("root")!;
const app = (
  <StrictMode>
    <App path={location.pathname.slice(import.meta.env.BASE_URL.length)} />
  </StrictMode>
);
// The HTML is in one language. A visitor with another gets the page drawn again in theirs, before it's shown.
if (root.firstElementChild && i18n.language === WRITTEN) hydrateRoot(root, app);
else createRoot(root).render(app);
