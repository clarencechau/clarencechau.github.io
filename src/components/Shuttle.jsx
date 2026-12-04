import { useEffect, useRef, useState } from "react";
import { track } from "../lib/analytics.js";
import "./Shuttle.css";

/**
 * A doodled shuttlecock living in the hero. Swipe the mouse through it (or tap
 * it on a phone) to hit it; keep it off the floor to build a rally.
 *
 * The physics is a tiny shuttle model: gravity plus heavy quadratic air drag,
 * so it leaves the "racket" fast, slows sharply, and floats down cork-first.
 */

// Max height of a hit ≈ (TERMINAL²/GRAVITY)/2 · ln(1 + v₀²/TERMINAL²).
// Mouse: a good swing climbs ~450px and hangs long enough to hit again.
// Touch: floatier, so there's time to tap it again with a finger.
const PHYSICS = {
  mouse: { gravity: 1150, terminal: 650 }, // px/s², px/s
  touch: { gravity: 900, terminal: 420 },
};
const RADIUS = 34; // hit radius, px
const LENGTH = 58; // drawn length of the shuttle, px
const MAX_SPEED = 2700;
const COOLDOWN = 170; // ms between hits
const BEST_KEY = "shuttle-best";

const readBest = () => {
  try {
    return Number(localStorage.getItem(BEST_KEY)) || 0;
  } catch {
    return 0;
  }
};

/** Short ink strokes radiating from the hit point (drawn once, reused). */
const IMPACT_SVG = (() => {
  const lines = [];
  const n = 7;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.3;
    const r1 = 13;
    const r2 = i % 2 ? 19 : 22;
    const p = (r) => `${(24 + Math.cos(a) * r).toFixed(1)} ${(24 + Math.sin(a) * r).toFixed(1)}`;
    lines.push(`M${p(r1)}L${p(r2)}`);
  }
  return `<svg viewBox="0 0 48 48" width="48" height="48" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="${lines.join("")}"/></svg>`;
})();

/** Distance from point (px,py) to segment (ax,ay)-(bx,by). */
function segmentDistance(ax, ay, bx, by, px, py) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return Math.hypot(ax + t * dx - px, ay + t * dy - py);
}

/** Shortest-way interpolation between two angles in degrees. */
function lerpAngle(a, b, t) {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return a + d * t;
}

function ShuttleDoodle() {
  // Drawn pointing right: cork on the right, feathers fanning to the left.
  return (
    <svg className="shuttle__svg" viewBox="0 0 64 40" width={LENGTH} height={LENGTH * (40 / 64)} aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {/* feather skirt */}
        <path className="shuttle__skirt" d="M44 13 L6 3 Q3 20 6 37 L44 27 Z" />
        {/* feather shafts */}
        <path d="M44 16 L5 12 M44 20 L4 20 M44 24 L5 28" strokeWidth="1.4" />
        {/* band around the skirt */}
        <path d="M30 10 Q28 20 30 30" strokeWidth="1.6" />
        {/* cork */}
        <path className="shuttle__cork" d="M44 12 Q60 12 60 20 Q60 28 44 28 Z" />
      </g>
    </svg>
  );
}

export default function Shuttle({ boundsRef, hint = "psst… hit the birdie", touchHint = "psst… tap the birdie!" }) {
  const layerRef = useRef(null);
  const shuttleRef = useRef(null);
  const trailRef = useRef(null);
  const hintRef = useRef(null);
  const state = useRef(null);
  const bestRef = useRef(0);

  const [enabled, setEnabled] = useState(false);
  const [rally, setRally] = useState(0);
  const [result, setResult] = useState(null);
  const [best, setBest] = useState(0);
  const [played, setPlayed] = useState(false);
  const [touch, setTouch] = useState(false);
  const [stacked, setStacked] = useState(false);

  // Decide on the client: no game for reduced-motion visitors.
  useEffect(() => {
    const b = readBest();
    bestRef.current = b;
    setBest(b);
    setTouch(window.matchMedia("(pointer: coarse)").matches);
    setEnabled(!window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  // Let the rally result linger, then fade.
  useEffect(() => {
    if (!result) return;
    const t = setTimeout(() => setResult(null), 3600);
    return () => clearTimeout(t);
  }, [result]);

  useEffect(() => {
    if (!enabled) return;
    const hero = boundsRef.current;
    const el = shuttleRef.current;
    if (!hero || !el) return;

    const s = (state.current = {
      x: 0, y: 0, vx: 0, vy: 0, angle: 90,
      resting: true, hits: 0, lastHit: 0,
      trail: [], w: 0, h: 0, floor: 0, ceil: 0,
      px: null, py: null, pt: 0, pvx: 0, pvy: 0,
      raf: 0, last: 0, tapHit: 0,
      stacked: false,
    });
    const coarse = window.matchMedia("(pointer: coarse)").matches;
    const { gravity: GRAVITY, terminal } = coarse ? PHYSICS.touch : PHYSICS.mouse;
    const DRAG = GRAVITY / (terminal * terminal);
    const stackedQuery = window.matchMedia("(max-width: 1199px)");

    const navHeight = () =>
      parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-height")) || 0;

    // Where the shuttle stands when nobody's playing. Desktop: on the floor
    // between the two columns. Tablet/phone (drawing on top): on the drawing's
    // "ground", next to the chair, so it's visible without scrolling.
    s.restX = 0;

    const render = () => {
      el.style.transform = `translate(${s.x}px, ${s.y}px) rotate(${s.angle}deg)`;
      const pts = s.trail.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
      trailRef.current?.setAttribute("points", pts);
    };

    const placeHint = () => {
      if (hintRef.current) hintRef.current.style.transform = `translate(${s.restX}px, ${s.floor - LENGTH * 0.5}px)`;
    };

    const layout = () => {
      const r = hero.getBoundingClientRect();
      s.w = r.width;
      s.h = r.height;
      s.ceil = navHeight() + RADIUS;
      const photo = stackedQuery.matches ? hero.querySelector(".hero__visual--drawing .hero__photo") : null;
      s.stacked = Boolean(photo);
      if (photo) {
        // The court is the drawing: land on its ground line, rest left of the chair.
        const p = photo.getBoundingClientRect();
        const top = p.top - r.top;
        s.floor = top + p.height * 0.92 - LENGTH / 2;
        s.restX = Math.max(RADIUS + 10, p.left - r.left + p.width * 0.08);
      } else {
        s.floor = r.height - 22 - LENGTH / 2;
        s.restX = s.w * 0.5;
      }
      setStacked(s.stacked);
      if (s.resting) {
        s.x = s.restX;
        s.y = s.floor;
      } else {
        s.x = Math.min(Math.max(s.x, RADIUS), s.w - RADIUS);
        s.y = Math.min(s.y, s.floor);
      }
      placeHint();
      render();
    };

    const endRally = () => {
      const hits = s.hits;
      s.hits = 0;
      if (!hits) return;
      const record = hits > bestRef.current;
      if (record) {
        bestRef.current = hits;
        try {
          localStorage.setItem(BEST_KEY, String(hits));
        } catch {}
      }
      setBest(bestRef.current);
      setRally(0);
      setResult({ hits, record, best: bestRef.current, id: Date.now() });
    };

    const step = (dt) => {
      const speed = Math.hypot(s.vx, s.vy);
      s.vx += -DRAG * speed * s.vx * dt;
      s.vy += (GRAVITY - DRAG * speed * s.vy) * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;

      if (s.x < RADIUS) {
        s.x = RADIUS;
        s.vx = Math.abs(s.vx) * 0.55;
      } else if (s.x > s.w - RADIUS) {
        s.x = s.w - RADIUS;
        s.vx = -Math.abs(s.vx) * 0.55;
      }
      if (s.y < s.ceil) {
        s.y = s.ceil;
        s.vy = Math.abs(s.vy) * 0.4;
      }
      if (s.y >= s.floor && s.vy > 0) {
        s.y = s.floor;
        endRally();
        if (s.vy > 260) {
          s.vy = -s.vy * 0.22; // a little bounce off the cork
          s.vx *= 0.5;
        } else {
          s.vx = 0;
          s.vy = 0;
          s.resting = true;
        }
      }
      // Cork leads the way in flight.
      const target = (Math.atan2(s.vy, s.vx) * 180) / Math.PI;
      s.angle = lerpAngle(s.angle, target, Math.min(1, dt * 12));
    };

    const tick = (now) => {
      const dt = Math.min(0.033, (now - s.last) / 1000);
      s.last = now;
      if (!s.resting) {
        step(dt);
        s.trail.push([s.x, s.y]);
        if (s.trail.length > 16) s.trail.shift();
      } else {
        // Settle upright on the cork and let the trail fade away.
        s.angle = lerpAngle(s.angle, 90, Math.min(1, dt * 8));
        s.trail.shift();
      }
      render();
      const settling = Math.abs(((((90 - s.angle) % 360) + 540) % 360) - 180) > 0.5;
      s.raf = !s.resting || s.trail.length || settling ? requestAnimationFrame(tick) : 0;
    };

    const kick = () => {
      if (!s.raf) {
        s.last = performance.now();
        s.raf = requestAnimationFrame(tick);
      }
    };

    const thwack = (x, y) => {
      el.firstChild?.animate?.(
        [{ scale: "1.25 0.8" }, { scale: "0.92 1.08" }, { scale: "1 1" }],
        { duration: 260, easing: "ease-out" },
      );
      const layer = layerRef.current;
      if (!layer) return;
      // A few short ink "impact lines" right where it was hit. Positioned with
      // left/top (not transform) so the pop animation scales it in place.
      const pop = document.createElement("span");
      pop.className = "shuttle__pop";
      pop.style.left = `${x}px`;
      pop.style.top = `${y}px`;
      pop.innerHTML = IMPACT_SVG;
      layer.appendChild(pop);
      setTimeout(() => pop.remove(), 400);
    };

    const hit = (vx, vy, now) => {
      const sp = Math.hypot(vx, vy);
      if (sp > MAX_SPEED) {
        vx *= MAX_SPEED / sp;
        vy *= MAX_SPEED / sp;
      }
      s.vx = vx;
      s.vy = vy;
      s.resting = false;
      s.lastHit = now;
      s.hits += 1;
      setRally(s.hits);
      track("birdie/hit", "Hit the homepage birdie", { once: true });
      if (s.hits === 10) track("birdie/rally-10", "Homepage birdie: 10-hit rally", { once: true });
      setResult(null);
      setPlayed(true);
      thwack(s.x, s.y);
      kick();
    };

    const local = (e) => {
      const r = hero.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };

    // Mouse / pen: swipe through the shuttle like a racket.
    const onMove = (e) => {
      if (e.pointerType === "touch") return;
      const [x, y] = local(e);
      const now = performance.now();
      if (s.px !== null) {
        const dt = Math.max(8, now - s.pt) / 1000;
        s.pvx = s.pvx * 0.35 + ((x - s.px) / dt) * 0.65;
        s.pvy = s.pvy * 0.35 + ((y - s.py) / dt) * 0.65;
        const near = segmentDistance(s.px, s.py, x, y, s.x, s.y) < RADIUS;
        const fast = Math.hypot(s.pvx, s.pvy) > 160;
        if (near && fast && now - s.lastHit > COOLDOWN) {
          // Follow the swing, but always lift it.
          hit(s.pvx * 0.85, Math.min(s.pvy * 0.85, 0) - 1100, now);
        }
      }
      s.px = x;
      s.py = y;
      s.pt = now;
    };
    const onLeave = () => {
      s.px = null;
    };

    // Click or tap right on it: a clean lift back towards the middle.
    const onDown = (e) => {
      const [x, y] = local(e);
      const now = performance.now();
      // Fingers are big and the shuttle moves: give touch a much larger target.
      const reach = RADIUS * (e.pointerType === "touch" ? 2.4 : 1.5);
      if (Math.hypot(x - s.x, y - s.y) > reach || now - s.lastHit < COOLDOWN) return;
      const towardMiddle = (s.w / 2 - s.x) * (s.stacked ? 0.6 : 0.9);
      s.tapHit = now;
      hit(towardMiddle + (Math.random() - 0.5) * (s.stacked ? 300 : 500), -1700 - Math.random() * 400, now);
    };
    // A tap on the shuttle shouldn't also click whatever is underneath it
    // (e.g. make the drawing talk).
    const onClickCapture = (e) => {
      if (performance.now() - s.tapHit < 500) {
        e.stopPropagation();
        e.preventDefault();
      }
    };

    layout();
    const ro = new ResizeObserver(layout);
    ro.observe(hero);
    hero.addEventListener("pointermove", onMove);
    hero.addEventListener("pointerleave", onLeave);
    hero.addEventListener("pointerdown", onDown);
    hero.addEventListener("click", onClickCapture, true);
    stackedQuery.addEventListener("change", layout);
    return () => {
      stackedQuery.removeEventListener("change", layout);
      hero.removeEventListener("click", onClickCapture, true);
      ro.disconnect();
      hero.removeEventListener("pointermove", onMove);
      hero.removeEventListener("pointerleave", onLeave);
      hero.removeEventListener("pointerdown", onDown);
      cancelAnimationFrame(s.raf);
    };
  }, [enabled, boundsRef]);

  if (!enabled) return null;

  const hintText = best > 0 ? `best rally: ${best} — beat it?` : touch ? touchHint : hint;

  return (
    <div ref={layerRef} className={`shuttle-layer${stacked ? " is-stacked" : ""}`} aria-hidden="true">
      <svg className="shuttle__trail-svg">
        <polyline ref={trailRef} className="shuttle__trail" points="" />
      </svg>

      <div ref={hintRef} className={`shuttle__hint${played ? " is-hidden" : ""}`}>
        <span>{hintText}</span>
        <svg className="shuttle__arrow" viewBox="0 0 60 60" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M8 6 C 30 6, 46 18, 44 44" />
          <path d="M34 36 L44 46 L52 34" />
        </svg>
        <svg className="shuttle__arrow shuttle__arrow--down" viewBox="0 0 30 40" width="22" height="30" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M12 3 C 18 14, 9 22, 15 35" />
          <path d="M8 28 L15 36 L22 29" />
        </svg>
      </div>

      <div ref={shuttleRef} className="shuttle">
        <ShuttleDoodle />
      </div>

      <div className="shuttle__score" data-show={rally > 0 || result ? "" : undefined}>
        {rally > 0 ? (
          <>
            rally <b>{rally}</b>
          </>
        ) : result ? (
          <span key={result.id}>
            {result.record && result.hits > 1 ? "new best! " : ""}
            {result.hits} {result.hits === 1 ? "hit" : "hits"} · best {result.best}
          </span>
        ) : null}
      </div>
    </div>
  );
}
