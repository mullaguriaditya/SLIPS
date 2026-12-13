"use client";

import type { PlayerView } from "@/game/view";
import type { Direction } from "@/game/types";
import { avatarFor, SEAT_HUES } from "@/lib/avatar";
import { MiniSlip } from "./Slip";

interface RoundTableProps {
  players: PlayerView[];
  meId: string;
  turnId: string | null;
  direction: Direction;
  round: number;
  /** Highlight this player (e.g. the announcer). */
  highlightId?: string | null;
  children?: React.ReactNode;
}

function DirectionIcon({ direction }: { direction: Direction }) {
  return (
    <svg
      viewBox="0 0 48 48"
      width="40"
      height="40"
      aria-hidden
      style={{ transform: direction === "anticlockwise" ? "scaleX(-1)" : undefined }}
      fill="none"
      stroke="currentColor"
      strokeWidth="4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M38 24a14 14 0 1 1-4.1-9.9" />
      <path d="M38 6v8.5h-8.5" />
    </svg>
  );
}

/** Players sit around a round table; "you" are always at the bottom. */
export function RoundTable({
  players,
  meId,
  turnId,
  direction,
  round,
  highlightId,
  children,
}: RoundTableProps) {
  const n = players.length;
  const mySeat = Math.max(
    0,
    players.findIndex((p) => p.id === meId),
  );
  const turnPlayer = players.find((p) => p.id === turnId);

  return (
    <div className="table-wrap" data-table>
      <div className="table-felt">
        <div className="dir-ring" data-dir={direction} aria-hidden />
      </div>
      <div className="table-center">
        <div className="flex flex-col items-center gap-1">
          <DirectionIcon direction={direction} />
          <span className="text-[11px] font-bold uppercase tracking-wider opacity-90 sm:text-xs">
            {direction === "clockwise" ? "Clockwise" : "Anticlockwise"}
          </span>
          {round > 0 && <span className="text-[11px] opacity-80 sm:text-xs">Round {round}</span>}
          {turnPlayer && (
            <span className="hidden max-w-full truncate text-sm font-bold sm:block">
              {turnPlayer.id === meId ? "Your turn" : `${turnPlayer.name}'s turn`}
            </span>
          )}
        </div>
      </div>
      {children}
      <ul className="m-0 list-none p-0" aria-label="Players at the table">
        {players.map((p) => {
          const rel = (p.seat - mySeat + n) % n;
          const angle = ((90 + (rel * 360) / n) * Math.PI) / 180;
          const left = 50 + 38 * Math.cos(angle);
          const top = 50 + 38 * Math.sin(angle);
          const active = p.id === turnId;
          const label = `${p.name}${p.id === meId ? " (you)" : ""}, holds ${p.count} slips${
            active ? ", their turn" : ""
          }${p.online ? "" : ", offline"}`;
          return (
            <li
              key={p.id}
              className="seat"
              data-seat-id={p.id}
              data-active={active}
              data-me={p.id === meId}
              data-offline={!p.online}
              style={{ left: `${left}%`, top: `${top}%` }}
              aria-label={label}
            >
              <div className="seat-avatar" style={{ "--hue": SEAT_HUES[p.seat % SEAT_HUES.length] } as React.CSSProperties}>
                <span aria-hidden>{avatarFor(p.name)}</span>
                {p.isHost && (
                  <span className="seat-tag" aria-hidden title="Host">
                    👑
                  </span>
                )}
                <span className="seat-count" aria-hidden>
                  <MiniSlip />
                  {p.count}
                </span>
                {highlightId === p.id && (
                  <span className="absolute -top-3 right-[-6px] text-lg" aria-hidden>
                    ✨
                  </span>
                )}
              </div>
              <span className="seat-name">{p.id === meId ? `${p.name} (you)` : p.name}</span>
              {!p.online && (
                <span className="rounded-full bg-black/60 px-2 text-[10px] font-bold uppercase tracking-wide text-white">
                  offline
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
