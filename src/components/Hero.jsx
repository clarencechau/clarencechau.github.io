import { useEffect, useRef, useState } from "react";
import site from "../site.config.js";
import Icon from "./Icon.jsx";
import Rich from "../lib/rich.jsx";
import Socials from "./Socials.jsx";
import Shuttle from "./Shuttle.jsx";
import { track } from "../lib/analytics.js";
import "./Hero.css";

function Backdrop() {
  const { heroBackground, heroVideo } = site.theme;
  if (heroBackground === "none") return null;
  if (heroBackground === "video" && heroVideo) {
    return (
      <div className="hero__bg hero__bg--video" aria-hidden="true">
        <video src={heroVideo} autoPlay loop muted playsInline />
      </div>
    );
  }
  if (heroBackground === "paper") {
    return (
      <div className="hero__bg hero__bg--paper" aria-hidden="true">
        <div className="hero__dots" />
        <div className="hero__wash hero__wash--1" />
        <div className="hero__wash hero__wash--2" />
      </div>
    );
  }
  return (
    <div className={`hero__bg hero__bg--${heroBackground}`} aria-hidden="true">
      <div className="hero__grid" />
      {heroBackground === "aurora" && (
        <>
          <div className="hero__blob hero__blob--1" />
          <div className="hero__blob hero__blob--2" />
        </>
      )}
    </div>
  );
}

const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The hero picture: a looping muted video when `hero.video` is set, else the image. */
function HeroMedia({ hero }) {
  const [reduced] = useState(prefersReducedMotion);
  const style = hero.imagePosition ? { objectPosition: hero.imagePosition } : undefined;
  if (hero.video && !reduced) {
    return (
      <video
        src={hero.video}
        poster={hero.image}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        disablePictureInPicture
        aria-label={hero.imageAlt ?? undefined}
        style={style}
      />
    );
  }
  return <img src={hero.image} alt={hero.imageAlt ?? ""} fetchPriority="high" style={style} />;
}

/**
 * A floating card on the hero photo. When `draggable`, visitors can grab it and
 * move it anywhere inside the hero (mouse, pen or touch). Double-click resets it.
 */
function HighlightCard({ highlight, index, draggable, boundsRef }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);

  // If the layout width changes (rotate phone, resize window), snap back home.
  useEffect(() => {
    if (!draggable) return;
    let width = window.innerWidth;
    const onResize = () => {
      if (window.innerWidth !== width) {
        width = window.innerWidth;
        setOffset({ x: 0, y: 0 });
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [draggable]);

  const onPointerDown = (e) => {
    if (!draggable || (e.pointerType === "mouse" && e.button !== 0)) return;
    const card = ref.current.getBoundingClientRect();
    const area = boundsRef.current.getBoundingClientRect();
    const navHeight = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav-height")) || 0;
    const pad = 8;
    // How far the card may travel in each direction before leaving the hero.
    drag.current = {
      startX: e.clientX,
      startY: e.clientY,
      x: offset.x,
      y: offset.y,
      minX: area.left + pad - card.left,
      maxX: area.right - pad - card.right,
      minY: Math.max(area.top, navHeight) + pad - card.top,
      maxY: area.bottom - pad - card.bottom,
    };
    ref.current.setPointerCapture(e.pointerId);
    setDragging(true);
    e.preventDefault();
  };

  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    setOffset({
      x: d.x + clamp(e.clientX - d.startX, d.minX, d.maxX),
      y: d.y + clamp(e.clientY - d.startY, d.minY, d.maxY),
    });
  };

  const onPointerUp = () => {
    drag.current = null;
    setDragging(false);
  };

  const classes = [
    "hero__chip",
    `hero__chip--${index % 4}`,
    draggable && "is-draggable",
    dragging && "is-dragging",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div
      ref={ref}
      className={classes}
      style={{ translate: `${offset.x}px ${offset.y}px` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={draggable ? () => setOffset({ x: 0, y: 0 }) : undefined}
      title={draggable ? "Drag me around \u2014 double-click to reset" : undefined}
    >
      <span className="hero__chip-icon">
        <Icon name={highlight.icon} size={18} />
      </span>
      <span>
        <strong>{highlight.title}</strong>
        {highlight.subtitle && <small>{highlight.subtitle}</small>}
      </span>
    </div>
  );
}

/** Click the drawing and he says something (lines come from hero.quips). */
function useQuips(quips = []) {
  const [quip, setQuip] = useState(null);
  const next = useRef(0);
  useEffect(() => {
    if (!quip) return;
    const t = setTimeout(() => setQuip(null), 2800);
    return () => clearTimeout(t);
  }, [quip]);
  const say = () => {
    if (!quips.length) return;
    track("drawing/click", "Clicked the drawing", { once: true });
    setQuip({ text: quips[next.current % quips.length], id: Date.now() });
    next.current += 1;
  };
  return [quip, say];
}

export default function Hero() {
  const { hero, person } = site;
  const heroRef = useRef(null);
  const [quip, say] = useQuips(hero.quips);
  const talkative = Boolean(hero.quips?.length);

  return (
    <section id="top" className="hero" ref={heroRef}>
      <Backdrop />
      <div className="container hero__inner">
        <div className="hero__copy">
          {person.status && (
            <p className="status-pill">
              <span className="pulse" aria-hidden="true" />
              {person.status}
            </p>
          )}
          <p className="hero__greeting">{hero.greeting}</p>
          <h1 className="hero__headline">
            <Rich text={hero.headline} />
          </h1>
          <p className="hero__tagline">
            <Rich text={hero.tagline} />
          </p>

          <div className="hero__buttons">
            {hero.buttons.map((b) => {
              const link = (
                <a
                  key={b.label}
                  href={b.href}
                  className={`btn ${b.primary ? "btn--primary" : "btn--ghost"}${b.variant ? ` btn--${b.variant}` : ""}`}
                  {...(b.track && { "data-goatcounter-click": b.track, "data-goatcounter-title": b.label })}
                >
                  {b.label}
                  {b.primary && <Icon name="arrow-right" />}
                </a>
              );
              if (!b.note) return link;
              // A handwritten note with a squiggly arrow pointing at the button.
              return (
                <span key={b.label} className={`btn-noted${b.variant ? ` btn-noted--${b.variant}` : ""}`}>
                  {link}
                  <span className="btn-note" aria-hidden="true">
                    <svg className="btn-note__arrow" viewBox="0 0 70 56" width="84" height="67">
                      <path pathLength="1" d="M66 6 C52 2 44 14 50 22 C56 30 66 22 58 16 C48 9 34 24 30 34 C26 43 18 48 7 50" />
                      <path pathLength="1" className="btn-note__head" d="M15 43 L6 50.5 L17 54" />
                    </svg>
                    <span className="btn-note__text">{b.note}</span>
                  </span>
                </span>
              );
            })}
          </div>

          <Socials />
        </div>

        {hero.image && (
          <div className={`hero__visual hero__visual--${hero.imageStyle ?? "photo"}`}>
            <div
              className={`hero__photo${talkative ? " is-talkative" : ""}`}
              style={hero.imageAspect ? { aspectRatio: hero.imageAspect } : undefined}
              {...(talkative && {
                role: "button",
                tabIndex: 0,
                "aria-label": `Say hi to ${person.firstName}`,
                onClick: say,
                onKeyDown: (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    say();
                  }
                },
              })}
            >
              <HeroMedia hero={hero} />
              {quip && (
                <span key={quip.id} className="hero__bubble" role="status">
                  {quip.text}
                </span>
              )}
            </div>
            {hero.highlights?.map((h, i) => (
              <HighlightCard
                key={h.title}
                highlight={h}
                index={i}
                draggable={Boolean(hero.draggableHighlights)}
                boundsRef={heroRef}
              />
            ))}
          </div>
        )}
      </div>
      {hero.game !== false && (
        <Shuttle boundsRef={heroRef} hint={hero.gameHint} touchHint={hero.gameHintTouch} />
      )}
    </section>
  );
}
