/**
 * DEV ONLY — autoplay for visual testing:
 *   /play/?bot=1[&level=pro][&score=10-10][&warp=7.5]
 * `warp` fast-forwards that many seconds of play before the first frame, so a
 * plain `chrome --headless --screenshot` captures a real mid-game moment.
 * (Imported dynamically behind import.meta.env.DEV, so it never ships.)
 */
import { simulate } from "./engine.js";

export function makeBot(game) {
  const g = game.state;
  let swing = null;
  let target = null;
  let lastPhase = "";
  return function botStep(t) {
    const sh = g.shuttle;
    if (g.phase !== lastPhase) {
      swing = null;
      target = null;
      lastPhase = g.phase;
    }
    const myServe = g.phase === "serve" && g.server === "player" && g.phaseT > 0.6;
    const incoming = g.phase === "rally" && g.lastHitter === "cpu";
    if (incoming && !swing && !target) {
      target = simulate(sh, 4).pts.find((p) => p.x < -0.4 && p.y < 2.3 && p.y > 0.4 && p.vy < 2) || null;
    }
    if (myServe && !swing) target = { x: sh.x, y: sh.y };
    let x = g.racket.x;
    let y = g.racket.y;
    if (target && !swing) {
      x = target.x - Math.cos(0.55) * 0.5;
      y = target.y - Math.sin(0.55) * 0.5;
      if (Math.hypot(sh.x - target.x, sh.y - target.y) < 1.0 || myServe) {
        const a = 0.5 + (Math.random() - 0.5) * 0.5;
        const len = 0.45 + Math.random() * 0.35;
        swing = { fx: target.x - Math.cos(a) * len, fy: target.y - Math.sin(a) * len, tx: target.x + Math.cos(a) * len, ty: target.y + Math.sin(a) * len, k: 0 };
      }
    }
    if (swing) {
      swing.k += 0.25;
      const k = Math.min(1, swing.k);
      x = swing.fx + (swing.tx - swing.fx) * k;
      y = swing.fy + (swing.ty - swing.fy) * k;
      if (swing.k > 1.6) {
        swing = null;
        target = null;
      }
    }
    game.setPointer(x, y, t);
  };
}
