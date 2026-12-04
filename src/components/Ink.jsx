import { useEffect, useLayoutEffect, useRef, useState } from "react";
import "./Ink.css";

/**
 * Hand-drawn ink marks that draw themselves around text when it scrolls into
 * view — like annotating a page in a sketchbook.
 *
 *   <Ink type="underline">Shopify</Ink>
 *   <Ink type="circle" color="var(--accent-2)">#1 in Canada</Ink>
 *   <Ink type="highlight">full-stack</Ink>
 *
 * In site.config.js text, use the shorthand from src/lib/rich.jsx:
 *   __underline__   ((circle))   ==highlight==
 */

/* ── Path generators. All work in the SVG's own pixel box (w × h), so the
   stroke stays an even width however long or tall the text is. ────────── */

const f = (n) => Math.round(n * 10) / 10;

/** Tiny seeded random so each mark is a little different but stable between renders. */
function rand(seed) {
  let s = seed % 2147483647 || 1;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

const SHAPES = {
  underline(w, h, r) {
    // A quick pen stroke: starts a touch low, bows, lifts at the end.
    const y = h * 0.6;
    const wob = h * (0.55 + r() * 0.25);
    return [
      `M ${f(w * 0.005)} ${f(y + wob * 0.3)} C ${f(w * 0.28)} ${f(y - wob * 0.2)}, ${f(w * 0.55)} ${f(y + wob * 0.65)}, ${f(w * 0.8)} ${f(y + wob * 0.05)} S ${f(w * 0.97)} ${f(y - wob * 0.55)}, ${f(w * 1.01)} ${f(y - wob * 0.9)}`,
    ];
  },
  double(w, h, r) {
    // An underline with a quick second pass, for headings.
    const [first] = SHAPES.underline(w, h * 0.6, r);
    const y2 = h * 0.92;
    return [
      first,
      `M ${f(w * 0.06)} ${f(y2)} Q ${f(w * 0.5)} ${f(y2 - h * 0.28)} ${f(w * 0.94)} ${f(y2 - h * 0.05)}`,
    ];
  },
  circle(w, h, r) {
    // A loose loop that overshoots where it started, like a quick pen circle.
    const cx = w / 2;
    const cy = h / 2;
    const rx = w / 2;
    const ry = h / 2;
    const start = -Math.PI * (1.08 + r() * 0.1);
    const sweep = Math.PI * 2.18;
    const steps = 48;
    const tilt = (r() - 0.5) * 0.08;
    const pts = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = start + sweep * t;
      // drift inward slightly so the end of the loop doesn't retrace the start
      const k = 1 - 0.06 * t + 0.025 * Math.sin(a * 3 + r());
      const x = cx + Math.cos(a) * rx * k;
      const y = cy + Math.sin(a) * ry * k + (x - cx) * tilt;
      pts.push([x, y]);
    }
    let d = `M ${f(pts[0][0])} ${f(pts[0][1])}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2;
      const my = (pts[i][1] + pts[i + 1][1]) / 2;
      d += ` Q ${f(pts[i][0])} ${f(pts[i][1])} ${f(mx)} ${f(my)}`;
    }
    return [d];
  },
  highlight(w, h, r) {
    const y = h * 0.55;
    return [`M 0 ${f(y + h * 0.06)} C ${f(w * 0.3)} ${f(y - h * 0.08 * r())}, ${f(w * 0.7)} ${f(y + h * 0.1)}, ${f(w)} ${f(y - h * 0.04)}`];
  },
};

/** Stroke width relative to the text size, per shape. */
const STROKE = { underline: 0.055, double: 0.05, circle: 0.05, highlight: 0.62 };

let counter = 0;

export default function Ink({ type = "underline", color, delay = 0, children }) {
  const ref = useRef(null);
  const svgRef = useRef(null);
  const [box, setBox] = useState(null);
  const [drawn, setDrawn] = useState(false);
  const [seed] = useState(() => 9301 + (counter++ * 49297) % 233280);
  const shape = SHAPES[type] ? type : "underline";

  // Size the drawing to the SVG's box (which is sized around the text by CSS).
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => {
      const r = svg.getBoundingClientRect();
      const fontSize = parseFloat(getComputedStyle(ref.current).fontSize) || 16;
      setBox((b) =>
        b && Math.abs(b.w - r.width) < 1 && Math.abs(b.h - r.height) < 1 && b.fs === fontSize
          ? b
          : { w: r.width, h: r.height, fs: fontSize },
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(svg);
    return () => ro.disconnect();
  }, []);

  // Draw once the mark is comfortably on screen.
  useEffect(() => {
    const el = ref.current;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !("IntersectionObserver" in window)) {
      setDrawn(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setDrawn(true);
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -18% 0px", threshold: 1 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const paths = box && box.w > 0 ? SHAPES[shape](box.w, box.h, rand(seed)) : [];
  const strokeWidth = box ? Math.max(1.6, box.fs * STROKE[shape]) : 2;

  return (
    <span
      ref={ref}
      className={`ink ink--${shape}${drawn ? " is-drawn" : ""}`}
      style={{ ...(color ? { "--ink": color } : null), "--ink-delay": `${delay}ms` }}
    >
      {children}
      <svg
        ref={svgRef}
        className="ink__svg"
        aria-hidden="true"
        focusable="false"
        viewBox={box ? `0 0 ${f(box.w)} ${f(box.h)}` : undefined}
      >
        {paths.map((d, i) => (
          <path
            key={i}
            d={d}
            pathLength="1"
            strokeWidth={i ? strokeWidth * 0.8 : strokeWidth}
            style={{ transitionDelay: `calc(var(--ink-delay) + ${i * 260}ms)` }}
          />
        ))}
      </svg>
    </span>
  );
}
