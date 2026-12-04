import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import site from "./src/site.config.js";

const escapeHtml = (s = "") =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** A tiny monogram favicon that follows your accent color. */
const faviconSvg = (initials, accent) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${accent}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="30" font-weight="700" fill="#fff">${initials}</text></svg>`;

/** Injects values from site.config.js into index.html (title, meta, accent…). */
function siteConfigHtml() {
  return {
    name: "site-config-html",
    transformIndexHtml(html, ctx) {
      const values = {
        TITLE: escapeHtml(site.meta.title),
        DESCRIPTION: escapeHtml(site.meta.description),
        URL: escapeHtml(site.meta.url),
        IMAGE: escapeHtml(`${site.meta.url}${site.hero.image}`),
        ACCENT: escapeHtml(site.theme.accent),
        ACCENT_2: escapeHtml(site.theme.accentSecondary ?? site.theme.accent),
        THEME_TOGGLE: site.theme.showThemeToggle ? "true" : "false",
        DEFAULT_MODE: escapeHtml(site.theme.defaultMode),
        FAVICON: `data:image/svg+xml,${encodeURIComponent(faviconSvg(site.person.initials, site.theme.accent))}`,
      };
      let out = html.replace(/%SITE_([A-Z0-9_]+)%/g, (m, key) => values[key] ?? m);
      // GoatCounter analytics: production builds only (never while developing).
      const gc = site.analytics?.goatcounter;
      if (gc && !ctx.server) {
        out = out.replace(
          "</head>",
          `    <script data-goatcounter="https://${gc}.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>\n  </head>`,
        );
      }
      return out;
    },
  };
}

export default defineConfig({
  plugins: [react(), siteConfigHtml()],
  // Accept both the new Vite prefix and the old Create-React-App one,
  // so an existing .env with REACT_APP_YOUTUBE_API_KEY keeps working.
  envPrefix: ["VITE_", "REACT_APP_"],
  build: {
    outDir: "dist",
    // Two pages: the site itself and the badminton game at /play/.
    rollupOptions: {
      // Shared chunks get hash-only names, so a module's name (e.g. "analytics")
      // can never end up in a URL that ad blockers block — that white-screened the
      // site for visitors with blockers.
      output: { chunkFileNames: "assets/c-[hash].js" },
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        play: fileURLToPath(new URL("./play/index.html", import.meta.url)),
      },
    },
  },
});
