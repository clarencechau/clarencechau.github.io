/**
 * Tiny wrapper around GoatCounter (privacy-friendly visit counting, no cookies).
 * (Deliberately NOT named analytics.js: ad blockers block such URLs, and in dev
 * Vite serves each module at its own path.)
 * The counting script is added to each page at build time by vite.config.js
 * when site.analytics.goatcounter is set; locally nothing is sent.
 *
 *   track("game-start/competitive/first-to-5", "Game started")
 *
 * Events show up in the GoatCounter dashboard next to normal page views.
 */
const sent = new Set();

export function track(path, title = path, { once = false } = {}) {
  if (typeof window === "undefined") return;
  if (once) {
    if (sent.has(path)) return;
    sent.add(path);
  }
  let tries = 0;
  const send = () => {
    const gc = window.goatcounter;
    if (gc && typeof gc.count === "function") {
      gc.count({ path, title, event: true });
    } else if (tries++ < 20) {
      setTimeout(send, 500); // the script loads async; wait for it a little
    }
  };
  send();
}
