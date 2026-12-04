/**
 * Canvas renderer for the badminton game — everything drawn like ink on paper,
 * in the colours of the hero drawing.
 */
import { COURT, RACKET_OFFSET } from "./engine.js";

const INK = "#1f56d8";
const ORANGE = "#ff6b1a";
const SKIN = "#fccaa6";
const PAPER = "#fbfaf4";
const PINK = "#ff5fa2";
const GREEN = "#4fa544"; // the leaf in the drink, from the hero drawing
const TEXT = "#121a3a";
const MUTED = "#6b6f84";
const HAND = '"Caveat Variable", "Caveat", cursive';

/** Fit the court to the canvas: returns scale (px per metre) and origin. */
export function layout(W, H) {
  const s = Math.min(W / 15.8, H / 6.4);
  return { s, ox: W / 2, gy: H - Math.max(36, H * 0.13) };
}

/** Optional pose images (transparent PNGs) that replace the doodle character. */
export function loadPoses(poses) {
  const out = {};
  if (!poses) return out;
  for (const [k, src] of Object.entries(poses)) {
    const img = new Image();
    img.src = src;
    out[k] = img;
  }
  return out;
}

export function drawScene(ctx, g, view, now, poseImages = {}) {
  const { s, ox, gy } = view;
  const X = (x) => ox + x * s;
  const Y = (y) => gy - y * s;
  const W = ctx.canvas.width / (window.devicePixelRatio || 1);
  const H = ctx.canvas.height / (window.devicePixelRatio || 1);
  ctx.clearRect(0, 0, W, H);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  drawCourt(ctx, X, Y, s, W, gy);
  if (g.predict !== null && g.predict !== undefined) drawLandingHint(ctx, X(g.predict), gy, s);
  drawShadow(ctx, g, X, gy, s);
  drawNet(ctx, X, Y, s);
  drawClarence(ctx, g, X, Y, s, now, poseImages);
  drawTrail(ctx, g, X, Y, s);
  drawShuttle(ctx, g.shuttle, X, Y, s);
  drawPops(ctx, g, X, Y, s);
  if (g.marker) drawMarker(ctx, g.marker, X, Y, s);
  drawOffscreen(ctx, g.shuttle, X, Y, s, W);
  if (g.racket.seen) drawRacket(ctx, g.racket, X, Y, s);
}

/* ── court & net ── */

function drawCourt(ctx, X, Y, s, W, gy) {
  const left = X(-COURT.half);
  const right = X(COURT.half);
  const mat = Math.max(10, s * 0.2); // depth of the court mat below the floor line

  // The court itself: a soft green mat between the baselines.
  ctx.save();
  ctx.fillStyle = GREEN;
  ctx.globalAlpha = 0.16;
  ctx.beginPath();
  ctx.roundRect(left, gy - 1, right - left, mat, [0, 0, 6, 6]);
  ctx.fill();
  // a fainter glow just above the floor so "in" reads at a glance
  const glow = ctx.createLinearGradient(0, gy - s * 0.5, 0, gy);
  glow.addColorStop(0, "rgba(79, 165, 68, 0)");
  glow.addColorStop(1, "rgba(79, 165, 68, 0.1)");
  ctx.globalAlpha = 1;
  ctx.fillStyle = glow;
  ctx.fillRect(left, gy - s * 0.5, right - left, s * 0.5);
  // mat edge
  ctx.strokeStyle = GREEN;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = Math.max(1.5, s * 0.018);
  ctx.beginPath();
  ctx.moveTo(left, gy + mat);
  ctx.lineTo(right, gy + mat);
  ctx.stroke();
  ctx.restore();

  // floor: a hand-drawn line, with hatching outside the court
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(2, s * 0.035);
  ctx.beginPath();
  ctx.moveTo(0, gy + 1);
  for (let x = 0; x <= W; x += 40) ctx.lineTo(x, gy + Math.sin(x * 0.013) * 1.2);
  ctx.stroke();
  ctx.globalAlpha = 0.14;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let x = -20; x < W; x += 14) {
    if (x + 10 > left && x < right) continue;
    ctx.moveTo(x, gy + 6);
    ctx.lineTo(x + 10, gy + 16);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  // court markings: baselines and short service lines as ticks on the floor
  const tick = (x, h, a) => {
    ctx.globalAlpha = a;
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.5, s * 0.022);
    ctx.beginPath();
    ctx.moveTo(X(x), gy - h);
    ctx.lineTo(X(x), gy + 4);
    ctx.stroke();
    // painted line on the mat
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = Math.max(2, s * 0.03);
    ctx.beginPath();
    ctx.moveTo(X(x), gy + 4);
    ctx.lineTo(X(x), gy + mat - 2);
    ctx.stroke();
  };
  for (const side of [-1, 1]) {
    tick(side * COURT.half, s * 0.18, 0.8);
    tick(side * COURT.short, s * 0.1, 0.45);
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = MUTED;
  ctx.font = `${Math.round(Math.max(15, s * 0.3))}px ${HAND}`;
  ctx.textAlign = "center";
  ctx.fillText("you", X(-COURT.half / 2), gy + Math.max(24, s * 0.42));
  ctx.fillText("clarence", X(COURT.half / 2), gy + Math.max(24, s * 0.42));
}

function drawNet(ctx, X, Y, s) {
  const x = X(0);
  const top = Y(COURT.net);
  const bottom = Y(COURT.net - 0.76);
  const w = s * 0.07;
  // mesh
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let y = top; y <= bottom; y += Math.max(5, s * 0.08)) {
    ctx.moveTo(x - w, y);
    ctx.lineTo(x + w, y);
  }
  ctx.moveTo(x - w, top);
  ctx.lineTo(x - w, bottom);
  ctx.moveTo(x + w, top);
  ctx.lineTo(x + w, bottom);
  ctx.stroke();
  ctx.restore();
  // post
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(3, s * 0.05);
  ctx.beginPath();
  ctx.moveTo(x, Y(0));
  ctx.lineTo(x, top - s * 0.04);
  ctx.stroke();
  // white tape along the top
  ctx.fillStyle = PAPER;
  ctx.lineWidth = Math.max(1.5, s * 0.02);
  ctx.beginPath();
  ctx.roundRect(x - w - 2, top - s * 0.05, w * 2 + 4, s * 0.09, 3);
  ctx.fill();
  ctx.stroke();
}

function drawLandingHint(ctx, x, gy, s) {
  ctx.save();
  ctx.strokeStyle = ORANGE;
  ctx.setLineDash([4, 5]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(x, gy - 2, s * 0.32, s * 0.08, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawShadow(ctx, g, X, gy, s) {
  const sh = g.shuttle;
  if (sh.y <= 0.02) return;
  const a = Math.max(0.06, 0.28 - sh.y * 0.03);
  ctx.fillStyle = `rgba(18, 26, 58, ${a})`;
  ctx.beginPath();
  ctx.ellipse(X(sh.x), gy - 1, s * 0.14, s * 0.035, 0, 0, Math.PI * 2);
  ctx.fill();
}

/* ── shuttle, trail, effects ── */

function drawShuttle(ctx, sh, X, Y, s) {
  const L = Math.max(26, s * 0.42); // drawn bigger than life so you can see it
  ctx.save();
  ctx.translate(X(sh.x), Y(sh.y) - (sh.y <= 0 ? L * 0.5 : 0));
  ctx.rotate(-sh.angle); // world angle (y up) → screen
  ctx.scale(L / 64, L / 64);
  ctx.translate(-32, -20);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2.2;
  // skirt
  ctx.fillStyle = PAPER;
  ctx.beginPath();
  ctx.moveTo(44, 13);
  ctx.lineTo(6, 3);
  ctx.quadraticCurveTo(3, 20, 6, 37);
  ctx.lineTo(44, 27);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(44, 16); ctx.lineTo(5, 12);
  ctx.moveTo(44, 20); ctx.lineTo(4, 20);
  ctx.moveTo(44, 24); ctx.lineTo(5, 28);
  ctx.moveTo(30, 10); ctx.quadraticCurveTo(28, 20, 30, 30);
  ctx.stroke();
  // cork
  ctx.fillStyle = ORANGE;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(44, 12);
  ctx.quadraticCurveTo(60, 12, 60, 20);
  ctx.quadraticCurveTo(60, 28, 44, 28);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawTrail(ctx, g, X, Y, s) {
  if (g.trail.length < 2) return;
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.globalAlpha = 0.4;
  ctx.lineWidth = 2;
  ctx.setLineDash([2, 9]);
  ctx.beginPath();
  g.trail.forEach(([x, y], i) => (i ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))));
  ctx.stroke();
  ctx.restore();
}

function drawPops(ctx, g, X, Y, s) {
  for (const p of g.pops) {
    const k = p.t / 0.35;
    const r1 = s * (0.18 + k * 0.12);
    const r2 = s * (0.3 + k * 0.18);
    ctx.save();
    ctx.globalAlpha = 1 - k;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.3;
      ctx.moveTo(X(p.x) + Math.cos(a) * r1, Y(p.y) + Math.sin(a) * r1);
      ctx.lineTo(X(p.x) + Math.cos(a) * r2, Y(p.y) + Math.sin(a) * r2);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawMarker(ctx, m, X, Y, s) {
  const x = X(m.x);
  const y = Y(m.y);
  const r = s * 0.13;
  ctx.save();
  ctx.strokeStyle = m.good ? INK : ORANGE;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - r, y - r * 0.6 - 4);
  ctx.lineTo(x + r, y + r * 0.6 - 4);
  ctx.moveTo(x + r, y - r * 0.6 - 4);
  ctx.lineTo(x - r, y + r * 0.6 - 4);
  ctx.stroke();
  ctx.fillStyle = m.good ? INK : ORANGE;
  ctx.font = `700 ${Math.round(Math.max(22, s * 0.45))}px ${HAND}`;
  ctx.textAlign = "center";
  ctx.fillText(m.label, x, y - s * 0.75);
  ctx.restore();
}

/** Little arrow at the top edge when the shuttle is above the screen. */
function drawOffscreen(ctx, sh, X, Y, s, W) {
  const y = Y(sh.y);
  if (y > 8) return;
  const x = Math.min(W - 16, Math.max(16, X(sh.x)));
  ctx.save();
  ctx.fillStyle = ORANGE;
  ctx.beginPath();
  ctx.moveTo(x, 8);
  ctx.lineTo(x - 8, 22);
  ctx.lineTo(x + 8, 22);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/* ── your racket (follows the pointer) ── */

function drawRacket(ctx, r, X, Y, s) {
  const speed = Math.hypot(r.vx, r.vy);
  // Head leads the swing; at rest it leans up and towards the net.
  const target = speed > 3 ? Math.atan2(r.vy, r.vx) : 1.0;
  let da = target - r.angle;
  da = Math.atan2(Math.sin(da), Math.cos(da));
  r.angle += da * 0.35;
  ctx.save();
  ctx.translate(X(r.x), Y(r.y));
  ctx.rotate(-r.angle);
  ctx.scale(s, s);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.035;
  // handle
  ctx.beginPath();
  ctx.moveTo(-0.2, 0);
  ctx.lineTo(-0.62, 0);
  ctx.stroke();
  ctx.strokeStyle = ORANGE;
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  ctx.moveTo(-0.48, 0);
  ctx.lineTo(-0.64, 0);
  ctx.stroke();
  // head with strings
  ctx.fillStyle = "rgba(251, 250, 244, 0.55)";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.2, 0.15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = 0.008;
  ctx.beginPath();
  for (let i = -0.18; i <= 0.18; i += 0.05) {
    ctx.moveTo(i, -0.16);
    ctx.lineTo(i, 0.16);
  }
  for (let j = -0.14; j <= 0.14; j += 0.05) {
    ctx.moveTo(-0.21, j);
    ctx.lineTo(0.21, j);
  }
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.2, 0.15, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/* ── Clarence ── */

/** Where his head is on screen (for speech bubbles). */
export function clarenceHead(g, view) {
  return { x: view.ox + g.cpu.x * view.s, y: view.gy - (g.cpu.jump + 2.0) * view.s };
}

/** Arm angle (0 = straight forward, + = up) and how far the racket is cocked back from the forearm. */
function armPose(g, now) {
  const c = g.cpu;
  if (c.swing > 0) {
    const k = 1 - c.swing; // 0 → 1 through the swing
    return c.swingKind === "high" ? { arm: 2.5 - k * 3.2, bend: 0.15 } : { arm: -1.4 + k * 2.8, bend: 0.2 };
  }
  // Getting ready for an incoming shot: cock the racket towards it.
  if (c.plan && c.plan.at - g.time < 0.5) {
    const dy = c.plan.y - (1.4 + c.jump);
    return dy > 0.3 ? { arm: 2.2, bend: 0.5 } : { arm: -0.9, bend: 0.4 };
  }
  // Ready position: forearm forward, racket up, gently breathing.
  return { arm: -0.15 + Math.sin(now / 420) * 0.05, bend: 1.45 };
}

function drawClarence(ctx, g, X, Y, s, now, poses) {
  const c = g.cpu;
  const pose = c.swing > 0 ? (c.swingKind === "high" ? "high" : "low") : "ready";
  const img = poses[pose] || poses.ready;
  if (img && img.complete && img.naturalWidth) {
    // Pose artwork: feet at the bottom centre, ~1.9 m tall.
    const h = s * 1.95;
    const w = h * (img.naturalWidth / img.naturalHeight);
    ctx.drawImage(img, X(c.x) - w / 2, Y(c.jump) - h, w, h);
    return;
  }
  const runAmt = Math.min(1, Math.abs(c.vx) / 2);
  ctx.save();
  ctx.translate(X(c.x), Y(c.jump));
  ctx.scale(-s, -s); // face left (towards the net), y up
  drawDoodle(ctx, {
    run: c.run,
    runAmt,
    crouch: c.jump > 0 ? 0 : 0.04 + runAmt * 0.04,
    ...armPose(g, now),
  });
  ctx.restore();
}

/** Stand-in character in the hero drawing's style (local units: metres, x = forward, y = up). */
function drawDoodle(ctx, p) {
  const LW = 0.026;
  const hipY = 0.93 - p.crouch;
  const shY = 1.42 - p.crouch;
  const headY = 1.64 - p.crouch;
  const swingLeg = Math.sin(p.run) * 0.24 * p.runAmt;

  const limb = (pts, w, fill) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.strokeStyle = INK;
    ctx.lineWidth = w + LW * 2;
    ctx.stroke();
    ctx.strokeStyle = fill;
    ctx.lineWidth = w;
    ctx.stroke();
  };
  const shoe = (x) => {
    ctx.fillStyle = PAPER;
    ctx.strokeStyle = INK;
    ctx.lineWidth = LW;
    ctx.beginPath();
    ctx.roundRect(x - 0.1, 0.0, 0.27, 0.1, 0.05);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = PINK;
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    ctx.moveTo(x, 0.08);
    ctx.lineTo(x + 0.08, 0.06);
    ctx.stroke();
  };
  const leg = (dx) => {
    const foot = [dx, 0.08];
    const knee = [dx * 0.5 + 0.07, (hipY + 0.08) / 2 + 0.02];
    limb([[0, hipY], knee, foot], 0.13, PAPER);
    shoe(dx);
  };

  // back leg, front leg
  leg(-0.14 - swingLeg);
  leg(0.1 + swingLeg);

  // back arm
  limb([[-0.04, shY - 0.04], [-0.14, shY - 0.3], [-0.12 + Math.sin(p.run) * 0.06 * p.runAmt, hipY + 0.04]], 0.09, ORANGE);

  // hood (behind the head) + hoodie body
  ctx.fillStyle = ORANGE;
  ctx.strokeStyle = INK;
  ctx.lineWidth = LW;
  ctx.beginPath();
  ctx.ellipse(-0.06, shY + 0.07, 0.17, 0.12, 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(-0.2, hipY - 0.1, 0.42, shY - hipY + 0.17, 0.12);
  ctx.fill();
  ctx.stroke();
  // pocket + drawstrings
  ctx.lineWidth = LW * 0.8;
  ctx.beginPath();
  ctx.moveTo(-0.1, hipY - 0.02);
  ctx.lineTo(-0.06, hipY + 0.16);
  ctx.lineTo(0.12, hipY + 0.16);
  ctx.lineTo(0.16, hipY - 0.02);
  ctx.stroke();
  ctx.strokeStyle = PAPER;
  ctx.lineWidth = 0.014;
  ctx.beginPath();
  ctx.moveTo(0.05, shY + 0.02);
  ctx.lineTo(0.06, shY - 0.14);
  ctx.moveTo(0.11, shY + 0.02);
  ctx.lineTo(0.12, shY - 0.12);
  ctx.stroke();

  // head
  const HR = 0.15;
  const hx = 0.03;
  ctx.fillStyle = SKIN;
  ctx.strokeStyle = INK;
  ctx.lineWidth = LW;
  ctx.beginPath();
  ctx.ellipse(hx, headY, HR * 0.95, HR, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // ear
  ctx.beginPath();
  ctx.ellipse(hx - 0.05, headY - 0.01, 0.03, 0.04, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // hair: a big wavy cobalt mop, like the drawing
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.moveTo(hx - 0.15, headY - 0.06);
  ctx.bezierCurveTo(hx - 0.22, headY + 0.1, hx - 0.12, headY + 0.24, hx + 0.02, headY + 0.22);
  ctx.bezierCurveTo(hx + 0.12, headY + 0.26, hx + 0.22, headY + 0.17, hx + 0.19, headY + 0.07);
  ctx.quadraticCurveTo(hx + 0.17, headY + 0.03, hx + 0.13, headY + 0.07);
  ctx.quadraticCurveTo(hx + 0.1, headY + 0.11, hx + 0.05, headY + 0.07);
  ctx.quadraticCurveTo(hx + 0.01, headY + 0.11, hx - 0.03, headY + 0.06);
  ctx.quadraticCurveTo(hx - 0.07, headY + 0.03, hx - 0.07, headY - 0.03);
  ctx.quadraticCurveTo(hx - 0.1, headY - 0.08, hx - 0.15, headY - 0.06);
  ctx.fill();
  // eye, brow + smile (facing the net)
  ctx.beginPath();
  ctx.arc(hx + 0.1, headY + 0.0, 0.016, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 0.014;
  ctx.beginPath();
  ctx.moveTo(hx + 0.07, headY + 0.045);
  ctx.lineTo(hx + 0.12, headY + 0.05);
  ctx.moveTo(hx + 0.07, headY - 0.07);
  ctx.quadraticCurveTo(hx + 0.11, headY - 0.095, hx + 0.135, headY - 0.06);
  ctx.stroke();

  // racket arm + racket
  const a = p.arm;
  const sh = [0.03, shY - 0.03];
  const elbow = [sh[0] + Math.cos(a - 0.35) * 0.28, sh[1] + Math.sin(a - 0.35) * 0.28];
  const hand = [elbow[0] + Math.cos(a) * 0.26, elbow[1] + Math.sin(a) * 0.26];
  limb([sh, elbow, hand], 0.09, ORANGE);
  ctx.fillStyle = SKIN;
  ctx.strokeStyle = INK;
  ctx.lineWidth = LW;
  ctx.beginPath();
  ctx.arc(hand[0], hand[1], 0.045, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  const ra = a + (p.bend ?? 0.15);
  const head = [hand[0] + Math.cos(ra) * 0.42, hand[1] + Math.sin(ra) * 0.42];
  ctx.lineWidth = 0.03;
  ctx.beginPath();
  ctx.moveTo(hand[0], hand[1]);
  ctx.lineTo(hand[0] + Math.cos(ra) * 0.27, hand[1] + Math.sin(ra) * 0.27);
  ctx.stroke();
  ctx.save();
  ctx.translate(head[0], head[1]);
  ctx.rotate(ra);
  ctx.fillStyle = "rgba(251, 250, 244, 0.6)";
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.16, 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 0.026;
  ctx.stroke();
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 0.008;
  ctx.beginPath();
  for (let i = -0.12; i <= 0.12; i += 0.05) {
    ctx.moveTo(i, -0.11);
    ctx.lineTo(i, 0.11);
  }
  ctx.moveTo(-0.15, 0);
  ctx.lineTo(0.15, 0);
  ctx.stroke();
  ctx.restore();
}

export { RACKET_OFFSET };
