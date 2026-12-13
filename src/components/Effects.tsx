"use client";

import { useEffect, useRef, useState, type MutableRefObject } from "react";
import type { RoomView } from "@/game/view";
import { playPaper } from "@/lib/sound";

const COLORS = ["#e8743b", "#f2b134", "#6aa56f", "#4f9bb8", "#d9578a", "#8e6bc4", "#fff3d6"];

/** A short burst of confetti. Mount it to trigger; it's hidden under reduced motion. */
export function Confetti({ count = 70 }: { count?: number }) {
  const [pieces] = useState(() =>
    Array.from({ length: count }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      dx: (Math.random() - 0.5) * 240,
      rot: (Math.random() - 0.5) * 1080,
      t: 2.2 + Math.random() * 2,
      d: Math.random() * 0.7,
      color: COLORS[i % COLORS.length],
      round: i % 3 === 0,
    })),
  );
  const [done, setDone] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setDone(true), 6000);
    return () => window.clearTimeout(id);
  }, []);
  if (done) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[90] overflow-hidden">
      {pieces.map((p) => (
        <span
          key={p.id}
          className="confetti"
          style={
            {
              left: `${p.left}%`,
              background: p.color,
              borderRadius: p.round ? "50%" : "2px",
              "--dx": `${p.dx}px`,
              "--rot": `${p.rot}deg`,
              "--t": `${p.t}s`,
              "--d": `${p.d}s`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

const SHUFFLE = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2;
  const rad = 38 + ((i * 13) % 30);
  return {
    dx: Math.cos(a * 2 + i) * rad,
    dy: Math.sin(a * 3 + i) * rad,
    r: ((i * 53) % 120) - 60,
    d: (i % 8) * -0.11,
  };
});

/**
 * Folded slips mixing together in the middle of the table. Plays when a round
 * begins; never blocks input (pointer-events: none).
 */
export function ShuffleOverlay({
  startedAt,
  skew,
}: {
  startedAt: number | null;
  skew: MutableRefObject<number>;
}) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!startedAt) return;
    const ago = Date.now() + skew.current - startedAt;
    if (ago > 2400) return;
    setActive(true);
    const sounds = [0, 450, 900, 1350].map((ms) => window.setTimeout(playPaper, ms));
    const end = window.setTimeout(() => setActive(false), Math.max(600, 2400 - ago));
    return () => {
      sounds.forEach(window.clearTimeout);
      window.clearTimeout(end);
    };
  }, [startedAt, skew]);

  if (!active) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-[5]" aria-hidden>
      {SHUFFLE.map((s, i) => (
        <span
          key={i}
          className="shuffle-slip paper"
          style={
            {
              "--dx": `${s.dx}%`,
              "--dy": `${s.dy}%`,
              "--r": `${s.r}deg`,
              "--d": `${s.d}s`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/**
 * Animates a paper slip flying from one seat to the next whenever anyone
 * passes, and plays a soft paper sound. Purely visual; never blocks play.
 */
export function PassEffects({
  view,
  skew,
}: {
  view: RoomView;
  skew: MutableRefObject<number>;
}) {
  const lastSeq = useRef<number | null>(null);
  const seq = view.lastPass?.seq ?? 0;

  useEffect(() => {
    const pass = view.lastPass;
    const previous = lastSeq.current;
    lastSeq.current = seq;
    if (!pass || previous === seq) return;
    const fresh = Date.now() + skew.current - pass.at < 2500;
    if (previous === null && !fresh) return; // first load: don't replay history

    playPaper();
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    const fromEl = document.querySelector(`[data-seat-id="${pass.from}"]`);
    const toEl = document.querySelector(`[data-seat-id="${pass.to}"]`);
    if (!fromEl || !toEl) return;
    const a = fromEl.getBoundingClientRect();
    const b = toEl.getBoundingClientRect();
    const size = 34;
    const x0 = a.left + a.width / 2 - size / 2;
    const y0 = a.top + a.height / 2 - size * 0.67;
    const x1 = b.left + b.width / 2 - size / 2;
    const y1 = b.top + b.height / 2 - size * 0.67;
    // Arc the flight towards the centre of the table.
    const tableEl = document.querySelector("[data-table]");
    const t = tableEl?.getBoundingClientRect();
    const cx = t ? t.left + t.width / 2 - size / 2 : (x0 + x1) / 2;
    const cy = t ? t.top + t.height / 2 - size * 0.67 : (y0 + y1) / 2;
    const mx = (x0 + x1) / 2 + (cx - (x0 + x1) / 2) * 0.35;
    const my = (y0 + y1) / 2 + (cy - (y0 + y1) / 2) * 0.35;

    const flyer = document.createElement("div");
    flyer.className = "flyer paper";
    flyer.setAttribute("aria-hidden", "true");
    flyer.style.left = "0";
    flyer.style.top = "0";
    document.body.appendChild(flyer);
    const anim = flyer.animate(
      [
        { transform: `translate(${x0}px, ${y0}px) rotate(0deg) scale(0.8)`, opacity: 0.4 },
        { transform: `translate(${mx}px, ${my}px) rotate(200deg) scale(1.25)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${x1}px, ${y1}px) rotate(380deg) scale(0.8)`, opacity: 0.5 },
      ],
      { duration: 750, easing: "cubic-bezier(.4,.1,.3,1)" },
    );
    const remove = () => flyer.remove();
    anim.onfinish = remove;
    anim.oncancel = remove;
    // Only re-run when a new pass happens (lastPass is a fresh object every update).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seq]);

  return null;
}
