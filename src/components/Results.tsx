"use client";

import { useState } from "react";
import { matchingFourName } from "@/game/hand";
import type { RoomView } from "@/game/view";
import { avatarFor } from "@/lib/avatar";
import { ApiError, sendAction, type Session } from "@/lib/client";
import { Confetti } from "./Effects";
import { StackView } from "./StackView";

export function Results({ view, session }: { view: RoomView; session: Session }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isHost = view.meId === view.hostId;
  const winner = view.players.find((p) => p.id === view.announcerId);
  const winnerName = winner?.hand ? matchingFourName(winner.hand) : null;
  const roundRanking = [...view.players].sort((a, b) => b.roundPoints - a.roundPoints);
  const overall = [...view.players].sort((a, b) => b.total - a.total);
  const leader = overall[0];

  const run = async (type: "playAgain" | "toLobby") => {
    setBusy(true);
    setError(null);
    try {
      await sendAction(session, { type });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto grid w-full max-w-5xl gap-4 lg:grid-cols-2">
      <Confetti count={90} />

      <section
        className="card pop-in flex flex-col items-center gap-2 p-6 text-center lg:col-span-2"
        aria-label="Winner"
        style={{ background: "linear-gradient(160deg, color-mix(in srgb, var(--glow) 30%, var(--card-solid)), var(--card-solid))" }}
      >
        <div className="text-6xl" aria-hidden>
          🏆
        </div>
        <p className="m-0 text-sm font-extrabold uppercase tracking-widest text-soft">Round {view.round} winner</p>
        <h1 className="m-0 flex items-center gap-2 text-3xl font-extrabold sm:text-5xl">
          <span aria-hidden>{winner ? avatarFor(winner.name) : ""}</span>
          {winner?.id === view.meId ? "You won!" : winner?.name}
        </h1>
        <p className="m-0 text-lg">
          announced four <strong className="font-hand text-3xl">{winnerName}</strong> and sits at the bottom of the
          stack with <strong className="text-accent">{winner?.roundPoints} points</strong>
        </p>
      </section>

      <section className="card p-4 sm:p-6" aria-label="Scoreboard">
        <h2 className="mb-3 mt-0 text-xl font-extrabold">Scoreboard</h2>
        <div role="table" aria-label="Scores">
          <div role="row" className="grid grid-cols-[2rem_1fr_4.5rem_4.5rem] gap-2 px-2 pb-1 text-xs font-extrabold uppercase tracking-wider text-soft">
            <span role="columnheader">#</span>
            <span role="columnheader">Player</span>
            <span role="columnheader" className="text-right">Round</span>
            <span role="columnheader" className="text-right">Total</span>
          </div>
          {roundRanking.map((p, i) => (
            <div
              role="row"
              key={p.id}
              className={`grid grid-cols-[2rem_1fr_4.5rem_4.5rem] items-center gap-2 rounded-xl px-2 py-2 ${
                p.id === view.announcerId ? "bg-[color-mix(in_srgb,var(--glow)_28%,transparent)] font-extrabold" : ""
              } ${p.id === view.meId ? "ring-2 ring-accent" : ""}`}
            >
              <span role="cell" className="font-extrabold text-soft">
                {i + 1}
              </span>
              <span role="cell" className="flex min-w-0 items-center gap-2 font-bold">
                <span aria-hidden>{avatarFor(p.name)}</span>
                <span className="truncate">
                  {p.name}
                  {p.id === view.meId ? " (you)" : ""}
                </span>
                {p.id === view.announcerId && <span aria-label="Announcer">🏆</span>}
              </span>
              <span role="cell" className="text-right font-extrabold tabular-nums text-accent">
                +{p.roundPoints}
              </span>
              <span role="cell" className="text-right font-bold tabular-nums">
                {p.total}
              </span>
            </div>
          ))}
        </div>
        {view.round > 1 && leader && (
          <p className="m-0 mt-3 rounded-xl bg-black/5 px-3 py-2 text-center text-sm font-bold dark:bg-white/5">
            Overall leader after {view.round} rounds: {leader.name} ({leader.total} pts)
          </p>
        )}

        <div className="mt-4 flex flex-col gap-2">
          {isHost ? (
            <>
              <button
                type="button"
                className="btn btn-primary !min-h-14 text-lg"
                disabled={busy}
                onClick={() => run("playAgain")}
              >
                🔄 Play again
              </button>
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => run("toLobby")}>
                Back to lobby
              </button>
            </>
          ) : (
            <p className="m-0 rounded-2xl bg-black/5 px-4 py-3 text-center font-bold dark:bg-white/5" role="status">
              Waiting for the host to start the next round…
            </p>
          )}
          {error && (
            <p role="alert" className="m-0 text-center text-sm font-bold text-bad">
              {error}
            </p>
          )}
        </div>
      </section>

      <section aria-label="Final stack">
        <h2 className="mb-2 mt-0 text-xl font-extrabold">The final stack</h2>
        <StackView view={view} />
      </section>
    </div>
  );
}
