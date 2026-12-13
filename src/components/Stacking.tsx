"use client";

import { useState } from "react";
import { matchingFourName } from "@/game/hand";
import type { RoomView } from "@/game/view";
import { ApiError, sendAction, type Session } from "@/lib/client";
import { Confetti } from "./Effects";
import { StackView } from "./StackView";

export function Stacking({ view, session }: { view: RoomView; session: Session }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const announcer = view.players.find((p) => p.id === view.announcerId);
  const isHost = view.meId === view.hostId;
  const me = view.players.find((p) => p.id === view.meId);
  const waiting = view.players.filter((p) => !p.placed);
  const canPlace = me ? !me.placed : false;
  const announcedName = announcer?.hand ? matchingFourName(announcer.hand) : null;

  const run = async (type: "place" | "placeAll", targetId?: string) => {
    setBusy(true);
    setError(null);
    try {
      await sendAction(session, targetId ? { type, targetId } : { type });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto grid w-full max-w-4xl gap-4 md:grid-cols-[1fr_minmax(300px,380px)]">
      <Confetti />
      <section className="card flex flex-col items-center gap-3 p-5 text-center md:order-2 md:self-start">
        <div className="pop-in text-5xl" aria-hidden>
          📣
        </div>
        <h1 className="m-0 text-2xl font-extrabold">
          {announcer?.id === view.meId ? "You announced!" : `${announcer?.name} announced!`}
        </h1>
        {announcedName && (
          <p className="m-0 text-soft">
            Four matching slips: <strong className="font-hand text-2xl text-ink">{announcedName}</strong>
          </p>
        )}
        <p className="m-0 text-sm text-soft">
          The announcer sits at the bottom with <strong>{view.points[0]}</strong> points.
          Everyone else races to place their hand for the remaining points.
        </p>

        <div className="w-full rounded-2xl bg-black/5 p-3 dark:bg-white/5" role="status" aria-live="polite">
          {canPlace ? (
            <button
              type="button"
              className="btn btn-primary w-full !min-h-14 text-lg"
              disabled={busy}
              onClick={() => run("place")}
            >
              🖐️ Place my hand on the stack
            </button>
          ) : (
            <p className="m-0 font-bold">Your hand is on the stack.</p>
          )}
        </div>

        {waiting.length > 0 && (
          <p className="m-0 text-sm text-soft">
            Waiting: {waiting.map((p) => p.name).join(", ")}
          </p>
        )}

        {isHost && waiting.length > 0 && (
          <div className="flex w-full flex-col gap-2">
            {waiting.map((p) => (
              <button
                key={p.id}
                type="button"
                className="btn btn-secondary w-full"
                disabled={busy}
                onClick={() => run("place", p.id)}
              >
                Place {p.name}&apos;s hand for them
              </button>
            ))}
            <button type="button" className="btn btn-secondary w-full" disabled={busy} onClick={() => run("placeAll")}>
              Reveal all remaining hands
            </button>
          </div>
        )}
        {error && (
          <p role="alert" className="m-0 text-sm font-bold text-bad">
            {error}
          </p>
        )}
      </section>

      <section className="md:order-1" aria-label="The stack">
        <h2 className="mb-2 mt-0 text-lg font-extrabold">The stack</h2>
        <StackView view={view} />
      </section>
    </div>
  );
}
