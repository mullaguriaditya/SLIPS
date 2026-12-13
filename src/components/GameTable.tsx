"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import type { Slip } from "@/game/types";
import type { RoomView } from "@/game/view";
import { ApiError, sendAction, type Session } from "@/lib/client";
import { playTurn } from "@/lib/sound";
import { PassEffects, ShuffleOverlay } from "./Effects";
import { Hand } from "./Hand";
import { RoundTable } from "./RoundTable";

interface Props {
  view: RoomView;
  session: Session;
  skew: MutableRefObject<number>;
}

export function GameTable({ view, session, skew }: Props) {
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [selectedRaw, setSelectedRaw] = useState<string | null>(null);
  const [busy, setBusy] = useState<"pass" | "announce" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const me = view.players.find((p) => p.id === view.meId);
  const mySeat = me?.seat ?? 0;
  const n = view.players.length;
  const myTurn = view.turnId === view.meId;
  const turnPlayer = view.players.find((p) => p.id === view.turnId);
  const step = view.direction === "clockwise" ? 1 : -1;
  const nextPlayer = view.players[(((mySeat + step) % n) + n) % n];
  const selectedId = selectedRaw && view.hand.some((s) => s.id === selectedRaw) ? selectedRaw : null;
  const allOpen = view.hand.length > 0 && view.hand.every((s) => openIds.has(s.id));

  // Gentle nudge when the turn comes around to you.
  const prevTurn = useRef<string | null>(null);
  useEffect(() => {
    if (view.turnId === view.meId && prevTurn.current !== view.turnId) playTurn();
    prevTurn.current = view.turnId;
  }, [view.turnId, view.meId]);

  // Auto-dismiss errors.
  useEffect(() => {
    if (!error) return;
    const id = window.setTimeout(() => setError(null), 4000);
    return () => window.clearTimeout(id);
  }, [error]);

  const handleSlipClick = useCallback(
    (slip: Slip) => {
      const isOpen = openIds.has(slip.id);
      const isSelected = selectedId === slip.id;
      const nextOpen = new Set(openIds);
      if (!isOpen) {
        nextOpen.add(slip.id);
        setSelectedRaw(slip.id);
      } else if (!isSelected) {
        setSelectedRaw(slip.id);
      } else {
        nextOpen.delete(slip.id);
        setSelectedRaw(null);
      }
      setOpenIds(nextOpen);
    },
    [openIds, selectedId],
  );

  const doPass = useCallback(async () => {
    if (!selectedId || !myTurn || busy) return;
    setBusy("pass");
    setError(null);
    try {
      await sendAction(session, { type: "pass", slipId: selectedId });
      setOpenIds((s) => {
        const next = new Set(s);
        next.delete(selectedId);
        return next;
      });
      setSelectedRaw(null);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't pass the slip");
    } finally {
      setBusy(null);
    }
  }, [selectedId, myTurn, busy, session]);

  const doAnnounce = useCallback(async () => {
    if (!view.announce.ok || !myTurn || busy) return;
    setBusy("announce");
    setError(null);
    try {
      await sendAction(session, { type: "announce" });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't announce");
    } finally {
      setBusy(null);
    }
  }, [view.announce.ok, myTurn, busy, session]);

  // Keyboard: 1-5 pick a slip, P passes, A announces.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^[1-9]$/.test(e.key)) {
        const slip = view.hand[Number(e.key) - 1];
        if (slip) handleSlipClick(slip);
      } else if (e.key.toLowerCase() === "p") {
        void doPass();
      } else if (e.key.toLowerCase() === "a") {
        void doAnnounce();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view.hand, handleSlipClick, doPass, doAnnounce]);

  const toggleAll = () => {
    setOpenIds(allOpen ? new Set() : new Set(view.hand.map((s) => s.id)));
    if (allOpen) setSelectedRaw(null);
  };

  const offlineTurn = turnPlayer && !turnPlayer.online;
  const status = useMemo(() => {
    if (myTurn) return "Your turn";
    if (turnPlayer) return `${turnPlayer.name}'s turn`;
    return "";
  }, [myTurn, turnPlayer]);

  const announceHint = (() => {
    if (view.announce.ok) {
      return myTurn ? "You have four matching slips. Announce now!" : "You have four! Announce on your turn.";
    }
    if (view.announce.reason === "wait-for-round") {
      return "Four from the deal! Everyone must have one full turn first. Keep your four and pass a spare slip.";
    }
    return "Collect all four slips with the same name.";
  })();

  return (
    <div>
      <PassEffects view={view} skew={skew} />
      <div className="sr-only-live" role="status" aria-live="polite">
        {status}
        {offlineTurn ? `. ${turnPlayer?.name} is offline.` : ""}
      </div>

      <div className="grid items-start gap-4 land:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(380px,440px)]">
        <section aria-label="Table" className="flex flex-col gap-3">
          {myTurn ? (
            <div
              key="mine"
              className="turn-banner rounded-2xl px-4 py-3 text-center text-lg font-extrabold shadow-lg"
            >
              🎯 Your turn — pass a slip to {nextPlayer?.name}
            </div>
          ) : (
            <div className="card flex items-center justify-center gap-2 px-4 py-3 text-center font-bold">
              {offlineTurn ? (
                <span className="text-warn">
                  ⏳ {turnPlayer?.name} is offline. The game is waiting for them to rejoin.
                </span>
              ) : (
                <span>
                  Waiting for <span className="text-accent">{turnPlayer?.name}</span> to pass a slip to{" "}
                  {view.players[
                    (((turnPlayer?.seat ?? 0) + step) % n + n) % n
                  ]?.name}
                </span>
              )}
            </div>
          )}
          <RoundTable
            players={view.players}
            meId={view.meId}
            turnId={view.turnId}
            direction={view.direction}
            round={view.round}
          >
            <ShuffleOverlay startedAt={view.startedAt} skew={skew} />
          </RoundTable>
        </section>

        <section aria-label="Your slips" className="card flex flex-col gap-3 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 text-lg font-extrabold">Your slips</h2>
            <button type="button" className="btn btn-secondary !min-h-11 !px-3 text-sm" onClick={toggleAll}>
              {allOpen ? "Fold all" : "Unfold all"}
            </button>
          </div>

          <Hand hand={view.hand} openIds={openIds} selectedId={selectedId} onSlipClick={handleSlipClick} />

          <p className="m-0 text-center text-sm text-soft" aria-live="polite">
            {view.hand.length > 4
              ? "You received an extra slip. Choose one to pass on your turn."
              : "Tap a slip to unfold it. Only you can see your slips."}
          </p>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              className="btn btn-primary w-full !min-h-14 text-lg"
              disabled={!myTurn || !selectedId || busy !== null}
              onClick={doPass}
              aria-label={
                myTurn
                  ? selectedId
                    ? `Pass the selected slip to ${nextPlayer?.name}`
                    : "Select a slip to pass"
                  : "Passing is available on your turn"
              }
            >
              {busy === "pass"
                ? "Passing…"
                : !myTurn
                  ? "Wait for your turn"
                  : selectedId
                    ? `Pass to ${nextPlayer?.name} →`
                    : "Pick a slip to pass"}
            </button>
            <button
              type="button"
              className="btn btn-good w-full !min-h-14 text-lg"
              disabled={!view.announce.ok || !myTurn || busy !== null}
              onClick={doAnnounce}
              aria-describedby="announce-hint"
            >
              {busy === "announce" ? "Announcing…" : "📣 Announce!"}
            </button>
            <p id="announce-hint" className="m-0 text-center text-xs text-soft">
              {announceHint}
            </p>
          </div>

          {error && (
            <p role="alert" className="m-0 rounded-xl border border-bad px-3 py-2 text-center text-sm font-bold text-bad">
              {error}
            </p>
          )}
          <p className="m-0 hidden text-center text-xs text-soft lg:block">
            Keyboard: 1–5 pick a slip · P pass · A announce
          </p>
        </section>
      </div>
    </div>
  );
}
