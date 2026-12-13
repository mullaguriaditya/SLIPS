"use client";

import { useState } from "react";
import type { RoomView } from "@/game/view";
import { avatarFor, SEAT_HUES } from "@/lib/avatar";
import { ApiError, sendAction, type Session } from "@/lib/client";
import { CodeActions } from "./TopBar";

export function Lobby({ view, session }: { view: RoomView; session: Session }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isHost = view.meId === view.hostId;
  const count = view.players.length;
  const needed = Math.max(0, view.minPlayers - count);
  const canStart = isHost && needed === 0;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  const hasScores = view.players.some((p) => p.total > 0);

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-4 lg:grid-cols-[1.1fr_1fr]">
      <section className="card flex flex-col items-center gap-4 p-5 text-center sm:p-7" aria-label="Team code">
        <h1 className="m-0 text-2xl font-extrabold sm:text-3xl">
          {view.round > 0 ? "Ready for another round?" : "Waiting for players"}
        </h1>
        <p className="m-0 text-soft">Share this team code. Everyone joins from their own device.</p>
        <div
          className="flex gap-1.5 sm:gap-2"
          role="img"
          aria-label={`Team code ${view.code.split("").join(" ")}`}
        >
          {view.code.split("").map((ch, i) => (
            <span
              key={i}
              className="paper grid h-14 w-11 place-items-center text-3xl font-extrabold sm:h-20 sm:w-16 sm:text-5xl"
              style={{
                color: "var(--pen)",
                fontFamily: '"Segoe Print", "Bradley Hand", cursive',
                transform: `rotate(${((i * 5) % 7) - 3}deg)`,
                filter: "drop-shadow(0 3px 3px rgba(60,35,10,.3))",
              }}
            >
              {ch}
            </span>
          ))}
        </div>
        <CodeActions code={view.code} />

        <div className="mt-2 w-full border-t border-line pt-4">
          <h2 className="m-0 mb-2 text-sm font-extrabold uppercase tracking-wider text-soft">
            Pass direction
          </h2>
          <div
            role="radiogroup"
            aria-label="Pass direction"
            className="mx-auto grid max-w-sm grid-cols-2 gap-2 rounded-2xl bg-black/5 p-1.5 dark:bg-white/5"
          >
            {(["clockwise", "anticlockwise"] as const).map((dir) => {
              const active = view.direction === dir;
              return (
                <button
                  key={dir}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  disabled={!isHost || busy}
                  onClick={() => run(() => sendAction(session, { type: "setDirection", direction: dir }))}
                  className={`btn !min-h-12 !px-2 text-sm sm:text-base ${
                    active ? "btn-primary" : "btn-secondary"
                  } ${!isHost && !active ? "opacity-60" : ""}`}
                >
                  <span aria-hidden className="text-xl">
                    {dir === "clockwise" ? "↻" : "↺"}
                  </span>
                  {dir === "clockwise" ? "Clockwise" : "Anticlockwise"}
                </button>
              );
            })}
          </div>
          <p className="m-0 mt-2 text-xs text-soft">
            {isHost
              ? "The direction is fixed for the whole game."
              : "The host chooses the direction. It stays fixed for the whole game."}
          </p>
        </div>

        <div className="w-full">
          {isHost ? (
            <button
              type="button"
              className="btn btn-primary w-full !min-h-14 text-lg"
              disabled={!canStart || busy}
              onClick={() => run(() => sendAction(session, { type: "start" }))}
            >
              {canStart
                ? view.round > 0
                  ? "Start next round"
                  : "Shuffle & deal"
                : `Need ${needed} more player${needed === 1 ? "" : "s"} to start`}
            </button>
          ) : (
            <p className="m-0 rounded-2xl bg-black/5 px-4 py-3 font-bold dark:bg-white/5" role="status">
              Waiting for the host to start the game…
            </p>
          )}
          {error && (
            <p role="alert" className="m-0 mt-2 text-sm font-bold text-bad">
              {error}
            </p>
          )}
        </div>
      </section>

      <section className="card flex flex-col gap-3 p-5 sm:p-6" aria-label="Players">
        <div className="flex items-baseline justify-between">
          <h2 className="m-0 text-xl font-extrabold">Players</h2>
          <span className="text-sm font-bold text-soft">
            {count} / {view.maxPlayers} · min {view.minPlayers}
          </span>
        </div>
        <ul className="m-0 grid list-none gap-2 p-0">
          {view.players.map((p) => (
            <li
              key={p.id}
              className="pop-in flex items-center gap-3 rounded-2xl border border-line bg-cardsolid px-3 py-2"
            >
              <span
                className="grid h-11 w-11 flex-none place-items-center rounded-full border-[3px] text-2xl"
                style={{
                  background: `hsl(${SEAT_HUES[p.seat % SEAT_HUES.length]} 70% 90%)`,
                  borderColor: `hsl(${SEAT_HUES[p.seat % SEAT_HUES.length]} 55% 55%)`,
                }}
                aria-hidden
              >
                {avatarFor(p.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-extrabold">
                  {p.name}
                  {p.id === view.meId && <span className="font-bold text-soft"> (you)</span>}
                </span>
                <span className="block truncate text-xs text-soft">Slips: {p.slipName}</span>
                <span className="flex items-center gap-2 text-xs text-soft">
                  <span
                    className={`inline-block h-2 w-2 rounded-full ${p.online ? "bg-good" : "bg-soft/50"}`}
                    aria-hidden
                  />
                  {p.online ? "Online" : "Offline"}
                  {p.isHost && <span className="font-bold">· 👑 Host</span>}
                  {hasScores && <span className="font-bold">· {p.total} pts</span>}
                </span>
              </span>
              {isHost && p.id !== view.meId && (
                <button
                  type="button"
                  className="btn btn-danger btn-icon text-sm"
                  aria-label={`Remove ${p.name}`}
                  disabled={busy}
                  onClick={() => run(() => sendAction(session, { type: "kick", targetId: p.id }))}
                >
                  ✕
                </button>
              )}
            </li>
          ))}
          {Array.from({ length: Math.max(0, view.minPlayers - count) }).map((_, i) => (
            <li
              key={`empty-${i}`}
              className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-line px-3 py-3 text-soft"
            >
              <span className="grid h-11 w-11 flex-none place-items-center rounded-full border-2 border-dashed border-line">
                ?
              </span>
              Waiting for a player…
            </li>
          ))}
        </ul>
        <details className="rounded-2xl border border-line px-4 py-3 text-sm">
          <summary className="cursor-pointer font-extrabold">How to play</summary>
          <ol className="m-0 mt-2 grid gap-1 pl-5 text-soft">
            <li>Everyone writes their name on four slips. The server shuffles and deals four each.</li>
            <li>On your turn, pass one slip to the next player, or announce if you hold four matching slips.</li>
            <li>If you were dealt four matching slips, wait until everyone has had a turn before announcing.</li>
            <li>After an announcement, hands are stacked starting with the announcer: 1000, 900, 800…</li>
          </ol>
        </details>
      </section>
    </div>
  );
}
