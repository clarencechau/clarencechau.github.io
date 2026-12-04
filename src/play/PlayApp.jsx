import { useCallback, useEffect, useRef, useState } from "react";
import site from "../site.config.js";
import { createGame, DIFFICULTY } from "./engine.js";
import { clarenceHead, drawScene, layout, loadPoses } from "./draw.js";
import { track } from "../lib/analytics.js";
import "./play.css";

const cfg = site.play ?? {};
const POINT_OPTIONS = cfg.pointOptions ?? [3, 5, 11];
const DEFAULT_POINTS = cfg.pointsToWin ?? 5;
const POINTS_KEY = "play-points";
const QUIPS = {
  start: ["ready when you are", "don't go easy on me"],
  cpuPoint: ["too easy 😌", "gotta be quicker than that"],
  playerPoint: ["ok ok, nice shot", "lucky…"],
  smash: ["SMASH 💥"],
  whiff: ["…i meant to do that"],
  cpuWin: ["gg! rematch?"],
  playerWin: ["you actually beat me?! gg 🤝"],
  ...cfg.quips,
};
const RECORD_KEY = "play-record";
const DIFF_KEY = "play-difficulty";

const pickOne = (list) => list[Math.floor(Math.random() * list.length)];
/** Phones (either orientation) get a "bigger screen" note instead of the game.
 *  Same rule as the hidden "Challenge me" button in Hero.css, plus the device screen size. */
const PHONE_QUERY = "(max-width: 599px), (max-height: 500px) and (pointer: coarse)";
const isPhone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia(PHONE_QUERY).matches || Math.min(window.screen.width, window.screen.height) < 600);
const readRecord = () => {
  try {
    return { wins: 0, losses: 0, ...JSON.parse(localStorage.getItem(RECORD_KEY) || "{}") };
  } catch {
    return { wins: 0, losses: 0 };
  }
};

export default function PlayApp() {
  const canvasRef = useRef(null);
  const gameRef = useRef(null);
  const viewRef = useRef(null);
  const sayRef = useRef(() => {});

  const [screen, setScreen] = useState(() => (isPhone() ? "phone" : "menu")); // phone | menu | playing | over
  const [difficulty, setDifficulty] = useState(() => {
    try {
      return localStorage.getItem(DIFF_KEY) || "normal";
    } catch {
      return "normal";
    }
  });
  const [points, setPoints] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(POINTS_KEY));
      return POINT_OPTIONS.includes(saved) ? saved : DEFAULT_POINTS;
    } catch {
      return DEFAULT_POINTS;
    }
  });
  const [score, setScore] = useState({ you: 0, cpu: 0 });
  const [yourServe, setYourServe] = useState(false);
  const [bubble, setBubble] = useState(null);
  const [result, setResult] = useState(null);
  const [record, setRecord] = useState(readRecord);

  // Speech bubble above Clarence's head.
  const say = useCallback((text) => {
    const game = gameRef.current;
    if (!game || !viewRef.current) return;
    const p = clarenceHead(game.state, viewRef.current);
    setBubble({ text, x: p.x, y: p.y, id: Date.now() });
  }, []);
  sayRef.current = say;
  useEffect(() => {
    if (!bubble) return;
    const t = setTimeout(() => setBubble(null), 2200);
    return () => clearTimeout(t);
  }, [bubble]);

  // Engine + render loop (lives for the whole page).
  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const poses = loadPoses(cfg.poses);
    let lastPointQuip = 0;
    let cancelled = false; // React StrictMode runs this effect twice in dev

    const game = createGame({
      pointsToWin: DEFAULT_POINTS,
      onEvent: (e) => {
        if (e.type === "serve") setYourServe(e.server === "player");
        if (e.type === "hit") setYourServe(false);
        if (e.type === "point") {
          setScore(e.score);
          // Don't chatter on every point.
          if (!game.state.winner && Math.random() < 0.45 && performance.now() - lastPointQuip > 4000) {
            lastPointQuip = performance.now();
            sayRef.current(pickOne(e.winner === "cpu" ? QUIPS.cpuPoint : QUIPS.playerPoint));
          }
        }
        if (e.type === "smash" && Math.random() < 0.35) sayRef.current(pickOne(QUIPS.smash));
        if (e.type === "whiff" && Math.random() < 0.4) sayRef.current(pickOne(QUIPS.whiff));
        if (e.type === "over") {
          const won = e.winner === "player";
          const g = game.state;
          track(`game/${won ? "win" : "loss"}/${DIFFICULTY[g.diffKey].label}/first-to-${g.pointsToWin}`, `Game ${won ? "won" : "lost"} (${DIFFICULTY[g.diffKey].label}, first to ${g.pointsToWin})`);
          setResult({ won, score: e.score, longestRally: e.longestRally });
          setRecord((r) => {
            const next = { ...r, [won ? "wins" : "losses"]: r[won ? "wins" : "losses"] + 1 };
            try {
              localStorage.setItem(RECORD_KEY, JSON.stringify(next));
            } catch {}
            return next;
          });
          sayRef.current(pickOne(won ? QUIPS.playerWin : QUIPS.cpuWin));
          setTimeout(() => setScreen("over"), 900);
        }
      },
    });
    gameRef.current = game;
    // DEV ONLY: /play/?bot=1 autoplays (for visual testing); never in the production build.
    if (import.meta.env.DEV) {
      const q = new URLSearchParams(window.location.search);
      if (q.has("bot")) {
        import("./devBot.js").then(({ makeBot }) => {
          setTimeout(() => {
            if (cancelled) return;
            startRef.current(q.get("level") || "normal", Number(q.get("points")) || undefined);
            const sc = q.get("score")?.split("-").map(Number);
            if (sc?.length === 2) game.state.score = { you: sc[0], cpu: sc[1] };
            const bot = makeBot(game);
            let t = 0;
            const warp = Number(q.get("warp") || 0);
            for (let i = 0; i < warp * 60; i++) {
              t += 1 / 60;
              bot(t);
              game.step(1 / 60);
            }
            game.state.__bot = (dt) => bot((t += dt));
          }, 200);
        });
      }
    }

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      const W = window.innerWidth;
      const H = window.innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      viewRef.current = layout(W, H);
    };
    resize();
    window.addEventListener("resize", resize);

    // Pointer → racket (world coordinates).
    const toWorld = (e) => {
      const v = viewRef.current;
      return [(e.clientX - v.ox) / v.s, (v.gy - e.clientY) / v.s];
    };
    const onMove = (e) => {
      const [x, y] = toWorld(e);
      game.setPointer(x, y, e.timeStamp / 1000);
    };
    const onDown = (e) => {
      const [x, y] = toWorld(e);
      game.setPointer(x, y, e.timeStamp / 1000, { reset: e.pointerType === "touch" });
    };
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerdown", onDown);

    const onVisibility = () => game.pause(document.hidden);
    document.addEventListener("visibilitychange", onVisibility);

    let raf = 0;
    let last = performance.now();
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      game.state.__bot?.(dt);
      game.step(dt);
      drawScene(ctx, game.state, viewRef.current, now, poses);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerdown", onDown);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const startRef = useRef(null);
  const start = (diff = difficulty, pts = points) => {
    setDifficulty(diff);
    setPoints(pts);
    try {
      localStorage.setItem(DIFF_KEY, diff);
      localStorage.setItem(POINTS_KEY, String(pts));
    } catch {}
    setScore({ you: 0, cpu: 0 });
    setResult(null);
    setScreen("playing");
    gameRef.current.start(diff, pts);
    track(`game/start/${DIFFICULTY[diff].label}/first-to-${pts}`, `Game started (${DIFFICULTY[diff].label}, first to ${pts})`);
    setTimeout(() => sayRef.current(pickOne(QUIPS.start)), 300);
  };
  startRef.current = start;

  const playing = screen === "playing";
  const inGame = playing || screen === "over";

  return (
    <div className={`play ${playing ? "is-playing" : ""}`}>
      <canvas ref={canvasRef} className="play__canvas" aria-label="Badminton court" />

      <header className="play__bar">
        <a href="/" className="play__back">
          ← back to site
        </a>
        {inGame && (
          <div className="play__score" aria-live="polite">
            <span>
              you <b>{score.you}</b>
            </span>
            <span className="play__score-sep">·</span>
            <span>
              <b>{score.cpu}</b> clarence
            </span>
          </div>
        )}
        <span className="play__diff">{inGame ? `${DIFFICULTY[difficulty].label} · first to ${points}` : ""}</span>
      </header>

      {playing && yourServe && <p className="play__hint">your serve — swipe through the birdie</p>}

      {bubble && (
        <span key={bubble.id} className="play__bubble" style={{ left: bubble.x, top: bubble.y }}>
          {bubble.text}
        </span>
      )}

      {screen === "phone" && (
        <div className="play__panel card">
          <h1 className="play__title">bring a bigger screen 🖥️</h1>
          <p className="play__lead">
            This game needs room for a whole court, so it's made for laptops, desktops and tablets. Challenge me from
            one of those! In the meantime, the birdie on my homepage is very tappable.
          </p>
          <a href="/" className="btn btn--primary play__start">
            back to the site
          </a>
          <button
            type="button"
            className="play__anyway"
            onClick={() => {
              track("game/phone-play-anyway", "Phone: chose to play anyway");
              setScreen("menu");
            }}
          >
            play anyway
          </button>
        </div>
      )}

      {screen === "menu" && (
        <div className="play__panel card">
          <h1 className="play__title">challenge clarence 🏸</h1>
          <p className="play__lead">
            Your mouse is the racket — <b>swipe through the birdie</b> to hit it. The direction and speed of your swing
            decide where it goes.
          </p>
          <div className="play__option">
            <span className="play__option-label">first to</span>
            <div className="play__levels play__levels--points" role="radiogroup" aria-label="Points to win">
              {POINT_OPTIONS.map((n) => (
                <button
                  key={n}
                  type="button"
                  role="radio"
                  aria-checked={points === n}
                  className={`play__level ${points === n ? "is-active" : ""}`}
                  onClick={() => setPoints(n)}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>
          <div className="play__levels" role="radiogroup" aria-label="Difficulty">
            {Object.entries(DIFFICULTY).map(([key, d]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={difficulty === key}
                className={`play__level ${difficulty === key ? "is-active" : ""}`}
                onClick={() => setDifficulty(key)}
              >
                {d.label}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn--primary play__start" onClick={() => start()}>
            let's play
          </button>
          {record.wins + record.losses > 0 && (
            <p className="play__record">
              your record vs clarence: {record.wins}W – {record.losses}L
            </p>
          )}
        </div>
      )}

      {screen === "over" && result && (
        <div className="play__panel card">
          <h1 className="play__title">{result.won ? "you win! 🎉" : "clarence wins"}</h1>
          <p className="play__final">
            {result.score.you} – {result.score.cpu}
          </p>
          <p className="play__lead">
            {result.won
              ? difficulty === "pro"
                ? "You beat me on professional. Respect. 🫡"
                : `Not bad. Try “${DIFFICULTY[difficulty === "easy" ? "normal" : "pro"].label}” next?`
              : result.score.cpu - result.score.you <= 2
                ? "So close. Run it back?"
                : "Too easy. Run it back?"}
            {result.longestRally > 2 && ` Longest rally: ${result.longestRally} shots.`}
          </p>
          <div className="play__actions">
            <button type="button" className="btn btn--primary" onClick={() => start()}>
              rematch
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setScreen("menu")}>
              change settings
            </button>
            <a href="/" className="btn btn--ghost">
              back to site
            </a>
          </div>
          <p className="play__record">
            your record vs clarence: {record.wins}W – {record.losses}L
          </p>
        </div>
      )}
    </div>
  );
}
