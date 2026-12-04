/**
 * "Challenge Clarence" — a side-view badminton game.
 *
 * World units are metres and seconds, with y pointing up and the net at x = 0.
 * You play the left half with your mouse/finger as the racket; Clarence (the
 * computer) plays the right half.
 *
 * This module has no React and no DOM requirements in headless mode, so the
 * rules and the opponent can be exercised by scripts (see scripts/sim-play.mjs).
 */

export const COURT = {
  half: 6.7, // net → baseline
  net: 1.55, // net height at the posts
  short: 1.98, // net → short service line
};

// Shuttle aerodynamics: real shuttles have a terminal velocity of ~6.8 m/s.
// Slightly heavier here so it doesn't hang in the air as long.
const GRAVITY = 9.81;
const TERMINAL = 7.4;
const DRAG = GRAVITY / (TERMINAL * TERMINAL);

/** The world runs in slight slow-motion so it's playable with a mouse. */
export const TIME_SCALE = 0.82;
/** Swing → shot power. Scaled with TIME_SCALE so a given swipe hits about as hard. */
const POWER = 0.9 * (TIME_SCALE / 0.62);

/** How close (m) the racket head must pass to the shuttle to hit it. */
const HIT_RADIUS = 0.38;
/** Where your racket can go: your half of the court, up to jump-smash height. */
export const REACH = { minX: -7.4, maxX: -0.1, minY: 0.06, maxY: 3.3 };
/** Clarence's racket head sits this far in front (net-side) of his body. */
export const RACKET_OFFSET = 0.5;
const CPU_MIN_X = 0.45;
const CPU_MAX_X = 7.3;

export const DIFFICULTY = {
  easy: {
    label: "casual", speed: 3.3, accel: 14, reaction: 0.34, reach: 2.5,
    smash: 0.05, drop: 0.3, aimAway: 0.25, err: 0.085, judgement: 0.8, whiff: 0.14, assist: true,
  },
  normal: {
    label: "competitive", speed: 4.4, accel: 18, reaction: 0.24, reach: 2.75,
    smash: 0.22, drop: 0.35, aimAway: 0.6, err: 0.05, judgement: 0.9, whiff: 0.07, assist: false,
  },
  pro: {
    label: "national team", speed: 5.6, accel: 24, reaction: 0.15, reach: 2.95,
    smash: 0.4, drop: 0.4, aimAway: 0.9, err: 0.03, judgement: 0.97, whiff: 0.025, assist: false,
  },
};

/* ── helpers ──────────────────────────────────────────────────────────── */

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const rand = (a, b) => a + Math.random() * (b - a);
function gauss() {
  let u = 0;
  let v = 0;
  while (!u) u = Math.random();
  while (!v) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function pick(options) {
  const total = options.reduce((s, [, w]) => s + w, 0);
  let r = Math.random() * total;
  for (const [k, w] of options) if ((r -= w) <= 0) return k;
  return options[options.length - 1][0];
}

/** Advance a shuttle by dt with gravity + quadratic drag. */
function fly(b, dt) {
  const sp = Math.hypot(b.vx, b.vy);
  b.vx += -DRAG * sp * b.vx * dt;
  b.vy += (-GRAVITY - DRAG * sp * b.vy) * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
}

/** Height at which a path segment crosses the net plane, or null if it doesn't. */
function netCrossing(px, py, x, y) {
  if (px < 0 === x < 0) return null;
  const f = px / (px - x);
  return py + (y - py) * f;
}

/** Fly a copy of the shuttle forward and report how the flight ends. */
export function simulate(b0, maxT = 5, dt = 1 / 120) {
  const b = { x: b0.x, y: b0.y, vx: b0.vx, vy: b0.vy };
  const pts = [];
  for (let t = 0; t < maxT; t += dt) {
    const px = b.x;
    const py = b.y;
    fly(b, dt);
    const yAt = netCrossing(px, py, b.x, b.y);
    if (yAt !== null && yAt < COURT.net && yAt > 0) return { pts, end: "net", t, x: 0, y: yAt };
    pts.push({ t: t + dt, x: b.x, y: b.y, vx: b.vx, vy: b.vy });
    if (b.y <= 0) return { pts, end: "land", t: t + dt, x: b.x };
  }
  return { pts, end: "air", t: maxT, x: b.x };
}

/** Launch speed that lands a shot at targetX for a given angle (dir -1 = towards you). */
export function solveSpeed(from, targetX, angleDeg, dir) {
  const a = (angleDeg * Math.PI) / 180;
  const land = (v) => {
    const r = simulate({ x: from.x, y: from.y, vx: dir * Math.cos(a) * v, vy: Math.sin(a) * v }, 6, 1 / 90);
    return r.end === "land" ? r.x : null;
  };
  let lo = 2;
  let hi = 100;
  for (let i = 0; i < 22; i++) {
    const mid = (lo + hi) / 2;
    const x = land(mid);
    const short = x === null || (dir < 0 ? x > targetX : x < targetX);
    if (short) lo = mid;
    else hi = mid;
  }
  const v = (lo + hi) / 2;
  const x = land(v);
  return x !== null && Math.abs(x - targetX) < 0.5 ? v : null;
}

/** Shortest distance between segments p1→p2 and q1→q2. */
function segSegDistance(p1, p2, q1, q2) {
  const d = (a, b, p) => {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / l2, 0, 1) : 0;
    return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
  };
  // Good enough for short per-frame segments: check endpoints against segments
  // plus the midpoints (catches crossings).
  return Math.min(
    d(p1, p2, q1), d(p1, p2, q2), d(q1, q2, p1), d(q1, q2, p2),
    d(p1, p2, { x: (q1.x + q2.x) / 2, y: (q1.y + q2.y) / 2 }),
  );
}

/* ── the game ─────────────────────────────────────────────────────────── */

/**
 * createGame({ pointsToWin, onEvent, render })
 *   onEvent({ type, ... }) — "serve" | "hit" | "point" | "over"
 *   render(game, realDt)   — optional draw callback (the canvas renderer)
 * Returns controls: start(difficulty), step(realDt), setPointer(...), etc.
 */
export function createGame({ pointsToWin: defaultPoints = 11, onEvent = () => {} } = {}) {
  let pointsToWin = defaultPoints;
  const g = {
    running: false,
    paused: false,
    diffKey: "normal",
    diff: DIFFICULTY.normal,
    time: 0, // world time
    realTime: 0,
    phase: "idle", // idle | serve | rally | point | over
    phaseT: 0, // real seconds in this phase
    server: "player",
    lastHitter: null,
    isServe: false,
    score: { you: 0, cpu: 0 },
    winner: null,
    shuttle: { x: -2.9, y: 1.05, vx: 0, vy: 0, angle: -Math.PI / 2, held: true },
    trail: [],
    pops: [],
    marker: null, // { x, y, label, good }
    predict: null, // landing hint (casual only)
    racket: { x: -3.6, y: 1.3, vx: 0, vy: 0, angle: 1.0, lastMove: -1, prevX: -3.6, prevY: 1.3, seen: false },
    cpu: {
      x: 3.6, vx: 0, targetX: 3.6, plan: null, reactAt: 0, nextPlan: 0,
      letGo: false, misjudge: false, swing: 0, swingKind: "high", jump: 0, jumpV: 0, run: 0,
    },
    stats: { rallyHits: 0, longestRally: 0 },
  };

  const emit = (e) => onEvent({ ...e, score: { ...g.score } });

  function setupServe() {
    const sh = g.shuttle;
    const c = g.cpu;
    g.phase = "serve";
    g.phaseT = 0;
    g.isServe = true;
    g.lastHitter = null;
    g.trail = [];
    g.marker = null;
    g.predict = null;
    g.stats.rallyHits = 0;
    sh.held = true;
    sh.vx = 0;
    sh.vy = 0;
    sh.angle = -Math.PI / 2;
    c.plan = null;
    c.letGo = false;
    if (g.server === "player") {
      sh.x = -2.9;
      sh.y = 1.05;
      c.targetX = 3.6;
    } else {
      c.x = 3.3;
      c.vx = 0;
      c.targetX = 3.3;
      sh.x = c.x - RACKET_OFFSET;
      sh.y = 0.95;
    }
    emit({ type: "serve", server: g.server });
  }

  function start(diffKey = "normal", points = pointsToWin) {
    pointsToWin = Math.max(1, Math.round(points)) || defaultPoints;
    g.pointsToWin = pointsToWin;
    g.diffKey = DIFFICULTY[diffKey] ? diffKey : "normal";
    g.diff = DIFFICULTY[g.diffKey];
    g.score = { you: 0, cpu: 0 };
    g.winner = null;
    g.server = "player";
    g.running = true;
    g.paused = false;
    g.cpu.x = 3.6;
    g.cpu.vx = 0;
    g.stats.longestRally = 0;
    setupServe();
  }

  function stop() {
    g.running = false;
    g.phase = "idle";
  }

  function endPoint(winner, label, mx, my) {
    if (g.phase !== "rally") return;
    g.phase = "point";
    g.phaseT = 0;
    g.predict = null;
    g.marker = { x: mx, y: my, label, good: winner === "player" };
    g.score[winner === "player" ? "you" : "cpu"] += 1;
    g.server = winner;
    g.stats.longestRally = Math.max(g.stats.longestRally, g.stats.rallyHits);
    if (g.score.you >= pointsToWin || g.score.cpu >= pointsToWin) g.winner = g.score.you > g.score.cpu ? "player" : "cpu";
    emit({ type: "point", winner, label, rally: g.stats.rallyHits });
  }

  function resolveLanding() {
    const x = g.shuttle.x;
    const hitter = g.lastHitter;
    const receiver = hitter === "player" ? "cpu" : "player";
    const landedOnHitterSide = hitter === "player" ? x < 0 : x >= 0;
    const inCourt = Math.abs(x) <= COURT.half + 0.04;
    if (landedOnHitterSide) endPoint(receiver, "fault!", x, 0);
    else if (!inCourt) endPoint(receiver, "out!", x, 0);
    else if (g.isServe && Math.abs(x) < COURT.short) endPoint(receiver, "short!", x, 0);
    else endPoint(hitter, "in!", x, 0);
  }

  /* ── hitting ── */

  function launch(vx, vy, by) {
    const sh = g.shuttle;
    const serving = g.phase === "serve";
    sh.vx = vx;
    sh.vy = vy;
    sh.held = false;
    g.isServe = serving;
    g.phase = "rally";
    g.lastHitter = by;
    g.stats.rallyHits += 1;
    g.pops.push({ x: sh.x, y: sh.y, t: 0 });
    g.predict = null;
    emit({ type: "hit", by, serve: serving });
  }

  function playerHit() {
    const r = g.racket;
    // Racket speed in world units (the world runs slower than real time).
    const vx = r.vx / TIME_SCALE;
    const vy = r.vy / TIME_SCALE;
    const sp = Math.hypot(vx, vy) || 1;
    let dx = vx / sp;
    let dy = vy / sp;
    // A little help: lean every swing towards "forward and up", so the
    // direction of your swing matters without wild swings always faulting.
    dx = dx * 0.72 + Math.cos(0.7) * 0.28;
    dy = dy * 0.72 + Math.sin(0.7) * 0.28;
    if (dx < 0.25) dx = 0.25;
    let angle = Math.atan2(dy, dx);
    let speed = clamp(sp * POWER, 9, 80);
    // Never let a real swing plop down on your own side: if this shot wouldn't
    // reach the net, flatten it towards 35° and add a bit of pace until it does.
    // (Hitting it into the net or out is still on you.)
    const sh = g.shuttle;
    for (let i = 0; i < 6; i++) {
      const sim = simulate({ x: sh.x, y: sh.y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed }, 6, 1 / 90);
      if (!(sim.end === "land" && sim.x < 0)) break;
      angle += (0.61 - angle) * 0.45;
      speed = Math.min(80, speed * 1.12 + 2);
    }
    launch(Math.cos(angle) * speed, Math.sin(angle) * speed, "player");
    const c = g.cpu;
    c.plan = null;
    c.letGo = false;
    c.reactAt = g.time + g.diff.reaction;
    c.nextPlan = c.reactAt;
    c.misjudge = Math.random() > g.diff.judgement;
  }

  function cpuLaunch(targetX, angleDeg, kind, errScale = 1) {
    const sh = g.shuttle;
    const c = g.cpu;
    const from = { x: sh.x, y: sh.y };
    let angle = angleDeg;
    let v = solveSpeed(from, targetX, angle, -1);
    if (v === null) {
      const fallbacks =
        kind === "serve-high"
          ? [angleDeg + 4, angleDeg - 6, 50, 65]
          : kind.startsWith("serve")
            ? [angleDeg + 4, angleDeg + 8, 22, 28]
            : [angleDeg + 8, 30, 45, 58, 68];
      for (const a of fallbacks) {
        v = solveSpeed(from, targetX, a, -1);
        if (v !== null) {
          angle = a;
          break;
        }
      }
    }
    if (v === null) {
      v = 28;
      angle = 50;
    }
    // Human error: a little noise on every shot.
    const err = g.diff.err * errScale;
    v *= 1 + gauss() * err;
    angle += gauss() * err * 35;
    const a = (angle * Math.PI) / 180;
    c.swing = 1;
    c.swingKind = sh.y > 1.35 ? "high" : "low";
    if (sh.y > 2.1) c.jumpV = Math.max(c.jumpV, 2.4);
    c.lastShot = kind;
    launch(-Math.cos(a) * v, Math.sin(a) * v, "cpu");
    c.plan = null;
    if (g.diff.assist) {
      const p = simulate(sh, 6, 1 / 90);
      if (p.end === "land" && p.x < 0) g.predict = p.x;
    }
    if (kind === "smash") emit({ type: "smash" });
  }

  /** Mixes it up, a third each: a high serve to the back, a fast flat serve, or a short serve that skims the net. */
  function cpuServe() {
    const r = Math.random();
    if (r < 1 / 3) cpuLaunch(rand(-6.2, -5.6), rand(46, 53), "serve-high", 0.25);
    else if (r < 2 / 3) cpuLaunch(rand(-6.3, -5.5), rand(13, 19), "serve-flat", 0.3);
    else cpuLaunch(rand(-2.75, -2.3), rand(13, 19), "serve-short", 0.16);
  }

  function cpuHit() {
    const sh = g.shuttle;
    const d = g.diff;
    const hx = sh.x;
    const hy = sh.y;
    // Aim away from where your racket is.
    const youAreForward = g.racket.x > -3.6;
    const options = [["clear", 1 + (youAreForward ? d.aimAway * 2 : 0)]];
    if (hy > 2.05) options.push(["smash", d.smash * 4]);
    if (hy > 1.0) options.push(["drop", d.drop * 2 + (youAreForward ? 0 : d.aimAway * 2)]);
    if (hy > 1.3) options.push(["drive", 0.6]);
    if (hy < 0.9 && hx < 2.4) options.push(["net", 0.8 + (youAreForward ? 0 : d.aimAway)]);
    if (hy < 0.9) options.push(["lift", 1.3]);
    const kind = pick(options);
    const shots = {
      smash: () => [rand(-5.6, -3.2), rand(-18, -8)],
      clear: () => [rand(-6.4, -5.6), rand(30, 42)],
      drop: () => [rand(-2.4, -1.3), hy > 2 ? rand(-4, 8) : rand(10, 25)],
      drive: () => [rand(-5.4, -3.8), rand(2, 9)],
      net: () => [rand(-1.6, -0.7), rand(30, 48)],
      lift: () => [rand(-6.3, -5.4), rand(42, 55)],
    };
    const [tx, ang] = shots[kind]();
    cpuLaunch(tx, ang, kind);
  }

  /* ── Clarence's brain ── */

  function plan() {
    const c = g.cpu;
    const d = g.diff;
    const sim = simulate(g.shuttle, 4);
    c.plan = null;
    if (sim.end === "net" || (sim.end === "land" && sim.x < 0)) {
      c.targetX = 2.6; // it's not coming over — just get ready
      return;
    }
    if (sim.end === "land") {
      const out = sim.x > COURT.half + 0.05;
      const shortServe = g.isServe && sim.x < COURT.short;
      const nearLine = sim.x > COURT.half - 0.5 && !out;
      // Leave balls that are going out (unless he misjudges it)…
      if ((out || shortServe) && !c.misjudge) {
        c.letGo = true;
        c.targetX = clamp(c.x, 2, 5);
        return;
      }
      // …and occasionally leave one that's actually in.
      if (nearLine && c.misjudge) {
        c.letGo = true;
        return;
      }
    }
    for (const p of sim.pts) {
      if (p.x < 0.25 || p.y > d.reach || p.y < 0.2) continue;
      const bodyX = clamp(p.x + RACKET_OFFSET, CPU_MIN_X, CPU_MAX_X);
      const travel = Math.abs(bodyX - c.x) / d.speed;
      if (travel <= p.t + 0.02) {
        c.plan = { ...p, bodyX, at: g.time + p.t };
        c.targetX = bodyX;
        return;
      }
    }
    // Can't get there in time — run for it anyway.
    const lx = sim.end === "land" ? sim.x : (sim.pts[sim.pts.length - 1]?.x ?? c.x);
    c.targetX = clamp(lx + RACKET_OFFSET, CPU_MIN_X, CPU_MAX_X);
  }

  function cpuThink(h) {
    const c = g.cpu;
    const d = g.diff;
    const sh = g.shuttle;
    if (g.phase === "rally" && g.lastHitter === "player") {
      if (!c.letGo && g.time >= c.reactAt && g.time >= c.nextPlan) {
        c.nextPlan = g.time + 0.1;
        plan();
      }
    } else if (g.phase === "rally" && g.lastHitter === "cpu") {
      c.targetX = 3.4; // recover to base
    } else if (g.phase === "serve") {
      c.targetX = g.server === "cpu" ? 3.3 : 3.6;
    }
    const want = clamp((c.targetX - c.x) * 6, -d.speed, d.speed);
    c.vx += clamp(want - c.vx, -d.accel * h, d.accel * h);
    c.x = clamp(c.x + c.vx * h, CPU_MIN_X, CPU_MAX_X);

    if (g.phase === "rally" && g.lastHitter === "player" && !c.letGo && sh.x > 0.05) {
      const rx = c.x - RACKET_OFFSET;
      if (Math.abs(sh.x - rx) < 0.42 && sh.y < d.reach && sh.y > 0.12) {
        // Nobody's perfect: sometimes he whiffs, more often on fast shots.
        const speed = Math.hypot(sh.vx, sh.vy);
        if (Math.random() < d.whiff * (1 + speed / 18)) {
          c.letGo = true;
          c.swing = 1;
          c.swingKind = sh.y > 1.35 ? "high" : "low";
          emit({ type: "whiff" });
        } else {
          cpuHit();
        }
      }
    }
    if (g.phase === "serve" && g.server === "cpu") {
      sh.x = c.x - RACKET_OFFSET;
    }
  }

  /* ── simulation step ── */

  function physics(h) {
    const sh = g.shuttle;
    g.time += h;
    cpuThink(h);
    if (sh.held) return;
    const px = sh.x;
    const py = sh.y;
    fly(sh, h);
    const yAt = netCrossing(px, py, sh.x, sh.y);
    if (yAt !== null && yAt > 0 && yAt < COURT.net) {
      // Into the net: it drops down on the hitter's side.
      sh.x = px < 0 ? -0.07 : 0.07;
      sh.y = yAt;
      sh.vx = 0;
      sh.vy = Math.min(sh.vy, 0) * 0.2;
      if (g.phase === "rally") endPoint(g.lastHitter === "player" ? "cpu" : "player", "net!", 0, yAt);
    }
    if (sh.y <= 0) {
      sh.y = 0;
      sh.vx = 0;
      sh.vy = 0;
      sh.held = true; // lies on the floor
      sh.angle = -Math.PI / 2;
      if (g.phase === "rally") resolveLanding();
    } else {
      const target = Math.atan2(sh.vy, sh.vx);
      let da = target - sh.angle;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      sh.angle += da * Math.min(1, h * 30);
    }
  }

  function checkPlayerHit(shStart) {
    const r = g.racket;
    const sh = g.shuttle;
    if (!r.seen) return;
    const myTurn =
      (g.phase === "serve" && g.server === "player") ||
      (g.phase === "rally" && g.lastHitter !== "player" && sh.x < 0.05);
    if (!myTurn) return;
    const speed = Math.hypot(r.vx, r.vy);
    if (speed < 1.4) return;
    const dist = segSegDistance({ x: r.prevX, y: r.prevY }, { x: r.x, y: r.y }, shStart, { x: sh.x, y: sh.y });
    if (dist < HIT_RADIUS) playerHit();
  }

  /** Advance the game by realDt seconds of wall-clock time. */
  function step(realDt) {
    const dt = Math.min(realDt, 1 / 20);
    g.realTime += dt;
    const c = g.cpu;
    const r = g.racket;
    // animation clocks (real time)
    c.swing = Math.max(0, c.swing - dt / 0.24);
    if (c.jump > 0 || c.jumpV > 0) {
      c.jumpV -= GRAVITY * dt;
      c.jump = Math.max(0, c.jump + c.jumpV * dt);
      if (c.jump === 0) c.jumpV = 0;
    }
    c.run += Math.abs(c.vx) * dt * 6;
    for (const p of g.pops) p.t += dt;
    g.pops = g.pops.filter((p) => p.t < 0.35);
    if (g.realTime - r.lastMove > 0.06) {
      r.vx *= 0.5;
      r.vy *= 0.5;
    }

    if (!g.running || g.paused) {
      r.prevX = r.x;
      r.prevY = r.y;
      return;
    }

    g.phaseT += dt;
    const shStart = { x: g.shuttle.x, y: g.shuttle.y };
    const subs = 4;
    for (let i = 0; i < subs; i++) physics((dt * TIME_SCALE) / subs);
    checkPlayerHit(shStart);
    r.prevX = r.x;
    r.prevY = r.y;

    const sh = g.shuttle;
    if (g.phase === "rally") {
      g.trail.push([sh.x, sh.y]);
      if (g.trail.length > 22) g.trail.shift();
    } else if (g.trail.length) {
      g.trail.shift();
    }

    if (g.phase === "serve" && g.server === "cpu" && g.phaseT > 1.0) cpuServe();
    if (g.phase === "point" && g.phaseT > 1.5) {
      if (g.winner) {
        g.phase = "over";
        g.running = false;
        emit({ type: "over", winner: g.winner, longestRally: g.stats.longestRally });
      } else {
        setupServe();
      }
    }
  }

  /** Feed the pointer position (world coords) at time t (seconds). */
  function setPointer(x, y, t, { reset = false } = {}) {
    const r = g.racket;
    const nx = clamp(x, REACH.minX, REACH.maxX);
    const ny = clamp(y, REACH.minY, REACH.maxY);
    if (reset || !r.seen) {
      r.x = r.prevX = nx;
      r.y = r.prevY = ny;
      r.vx = r.vy = 0;
      r.seen = true;
      r.lastMove = g.realTime;
      r.lastT = t;
      return;
    }
    const dt = Math.max(0.004, t - (r.lastT ?? t));
    const ivx = (nx - r.x) / dt;
    const ivy = (ny - r.y) / dt;
    r.vx = r.vx * 0.35 + ivx * 0.65;
    r.vy = r.vy * 0.35 + ivy * 0.65;
    r.x = nx;
    r.y = ny;
    r.lastT = t;
    r.lastMove = g.realTime;
  }

  return {
    state: g,
    start,
    stop,
    step,
    setPointer,
    pause: (p = true) => {
      g.paused = p;
    },
  };
}
