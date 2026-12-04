// Headless test: a scripted "player" bot vs Clarence's AI.
import { createGame, simulate, COURT, TIME_SCALE } from "../src/play/engine.js";

const diffs = process.argv.slice(2).length ? process.argv.slice(2) : ["easy", "normal", "pro"];
const POINTS = 400;

for (const diff of diffs) {
  const events = [];
  const game = createGame({ pointsToWin: 9999, onEvent: (e) => events.push(e) });
  const g = game.state;
  game.start(diff);
  let t = 0;
  const dt = 1 / 60;
  let swing = null; // { from, to, k }
  let points = 0;
  let stuck = 0;
  const labels = {};
  const winners = { player: 0, cpu: 0 };
  const rallies = [];
  const cpuShots = {};
  let target = null;
  let lastPhase = "";
  game.setPointer(-3.5, 1.2, 0, { reset: true });

  while (points < POINTS && t < 20000) {
    t += dt;
    const sh = g.shuttle;
    const myServe = g.phase === "serve" && g.server === "player";
    const incoming = g.phase === "rally" && g.lastHitter === "cpu";
    if (g.phase !== lastPhase) {
      swing = null;
      target = null;
      lastPhase = g.phase;
    }
    // Plan where to meet the shuttle (with a human-ish reaction delay).
    if (incoming && !swing && Math.random() < 0.25) {
      const sim = simulate(sh, 4);
      target = sim.pts.find((p) => p.x < -0.3 && p.y < 2.4 && p.y > 0.3 && p.vy < 3) || null;
    }
    if (myServe && !swing) target = { x: sh.x, y: sh.y };
    let px = g.racket.x;
    let py = g.racket.y;
    if (target && !swing) {
      const dir = { x: Math.cos(0.6), y: Math.sin(0.6) };
      px = target.x - dir.x * 0.45;
      py = target.y - dir.y * 0.45;
      const d = Math.hypot(sh.x - target.x, sh.y - target.y);
      if (d < 0.9 || myServe) {
        const ang = 0.6 + (Math.random() - 0.5) * 0.9;
        const len = 0.5 + Math.random() * 0.6;
        swing = {
          from: { x: target.x - Math.cos(ang) * len, y: target.y - Math.sin(ang) * len },
          to: { x: target.x + Math.cos(ang) * len, y: target.y + Math.sin(ang) * len },
          k: 0,
        };
      }
    }
    if (swing) {
      swing.k += 1 / 4;
      const k = Math.min(1, swing.k);
      px = swing.from.x + (swing.to.x - swing.from.x) * k;
      py = swing.from.y + (swing.to.y - swing.from.y) * k;
      if (swing.k >= 1.5) swing = null;
    }
    game.setPointer(px, py, t);
    const before = events.length;
    game.step(dt);
    for (const e of events.slice(before)) {
      if (e.type === "point") {
        points++;
        labels[`${e.winner}:${e.label}`] = (labels[`${e.winner}:${e.label}`] || 0) + 1;
        winners[e.winner]++;
        rallies.push(e.rally);
      }
    }
    if (g.cpu.lastShot) {
      cpuShots[g.cpu.lastShot] = (cpuShots[g.cpu.lastShot] || 0) + 1;
      g.cpu.lastShot = null;
    }
    if (g.phaseT > 90 && g.phase !== "point") {
      stuck++;
      console.log("STUCK", g.phase, g.server, JSON.stringify(g.shuttle));
      break;
    }
  }
  const avg = rallies.reduce((a, b) => a + b, 0) / rallies.length;
  console.log(`\n== ${diff}: ${points} points in ${(t / 60).toFixed(1)} game-min | bot won ${((winners.player / points) * 100).toFixed(0)}% | avg rally ${avg.toFixed(1)} hits | max ${Math.max(...rallies)} | stuck ${stuck}`);
  console.log("   outcomes:", Object.entries(labels).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", "));
  console.log("   cpu shots:", Object.entries(cpuShots).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", "));
}
