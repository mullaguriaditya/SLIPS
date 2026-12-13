"use client";

import { avatarFor } from "@/lib/avatar";
import type { Slip } from "@/game/types";

interface SlipCardProps {
  slip: Slip;
  index: number;
  open: boolean;
  selected: boolean;
  onClick: () => void;
}

/** A folded paper slip that unfolds when tapped to reveal the hand-written name. */
export function SlipCard({ slip, index, open, selected, onClick }: SlipCardProps) {
  // Gentle, stable tilt per slip so a row of slips looks hand-placed.
  const tilt = ((index * 37 + slip.name.length * 11) % 7) - 3;
  const label = open
    ? `Slip ${index + 1}: ${slip.name}.${selected ? " Selected to pass." : ""} Press to ${selected ? "fold it again" : "select it"}.`
    : `Slip ${index + 1}, folded. Press to unfold and select.`;
  return (
    <button
      type="button"
      className="slip"
      data-open={open}
      data-selected={selected}
      aria-label={label}
      aria-pressed={selected}
      onClick={onClick}
      style={{ "--i": index, "--tilt": tilt } as React.CSSProperties}
    >
      <span className="slip-paper paper">
        <span className="slip-creases" />
        <span className="slip-emoji" aria-hidden>
          {avatarFor(slip.name)}
        </span>
        <span className="slip-name">{slip.name}</span>
      </span>
    </button>
  );
}

/** Small, read-only paper face used on the stack and results. */
export function SlipFace({ name, size = 56 }: { name: string; size?: number }) {
  return (
    <span
      className="paper inline-grid place-items-center"
      style={{
        width: size,
        height: size * 1.25,
        filter: "drop-shadow(0 2px 2px rgba(60,35,10,.3))",
      }}
      role="img"
      aria-label={`Slip: ${name}`}
    >
      <span
        className="px-1 text-center leading-none"
        style={{
          fontFamily: '"Segoe Print", "Bradley Hand", cursive',
          fontWeight: 700,
          fontSize: size * 0.3,
          color: "var(--pen)",
          overflowWrap: "anywhere",
          transform: "rotate(-4deg)",
        }}
      >
        {name}
      </span>
    </span>
  );
}

export function MiniSlip() {
  return <span className="mini-slip paper" aria-hidden />;
}
