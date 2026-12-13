"use client";

import { useEffect, useRef, useState } from "react";
import { clearSession, loadSession, type Session } from "@/lib/client";
import { playCelebrate } from "@/lib/sound";
import { useRoom } from "@/lib/useRoom";
import { GameTable } from "./GameTable";
import { JoinGate } from "./JoinGate";
import { Lobby } from "./Lobby";
import { Results } from "./Results";
import { Stacking } from "./Stacking";
import { TopBar } from "./TopBar";

export function RoomClient({
  code,
  onNavigateHome,
}: {
  code: string;
  onNavigateHome: () => void;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setSession(loadSession(code));
    setReady(true);
  }, [code]);

  if (!ready) return <Splash text="Opening the table…" />;
  if (!session) {
    return <JoinGate code={code} onJoined={setSession} onNavigateHome={onNavigateHome} />;
  }
  return (
    <LiveRoom
      session={session}
      onLeft={() => {
        clearSession(code);
        onNavigateHome();
      }}
      onInvalid={() => {
        clearSession(code);
        setSession(null);
      }}
    />
  );
}

function Splash({ text }: { text: string }) {
  return (
    <main className="grid min-h-[100svh] place-items-center p-6">
      <p className="card px-6 py-4 text-lg font-bold" role="status">
        {text}
      </p>
    </main>
  );
}

function LiveRoom({
  session,
  onLeft,
  onInvalid,
}: {
  session: Session;
  onLeft: () => void;
  onInvalid: () => void;
}) {
  const { view, status, skew } = useRoom(session);
  const prevPhase = useRef<string | null>(null);
  const [slowReconnect, setSlowReconnect] = useState(false);

  // Celebration sound when a round gets announced.
  useEffect(() => {
    if (!view) return;
    if (prevPhase.current && prevPhase.current !== "stacking" && view.phase === "stacking") {
      playCelebrate();
    }
    prevPhase.current = view.phase;
  }, [view]);

  // Only show the "reconnecting" notice if it lasts a few seconds.
  useEffect(() => {
    if (status !== "reconnecting") {
      setSlowReconnect(false);
      return;
    }
    const id = window.setTimeout(() => setSlowReconnect(true), 3000);
    return () => window.clearTimeout(id);
  }, [status]);

  useEffect(() => {
    if (status === "denied") onInvalid();
  }, [status, onInvalid]);

  if (status === "closed") {
    return (
      <main className="grid min-h-[100svh] place-items-center p-6">
        <div className="card flex max-w-md flex-col items-center gap-3 p-8 text-center">
          <div className="text-5xl" aria-hidden>
            🍂
          </div>
          <h1 className="m-0 text-2xl font-extrabold">This room has ended</h1>
          <p className="m-0 text-soft">
            The host closed the room, or it expired after a period of inactivity.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={onLeft}
          >
            Back to home
          </button>
        </div>
      </main>
    );
  }

  if (!view) return <Splash text="Joining the table…" />;

  return (
    <main className="mx-auto w-full max-w-6xl px-3 pb-8 pt-[max(0.25rem,env(safe-area-inset-top))] sm:px-5">
      <TopBar session={session} isHost={view.meId === view.hostId} phase={view.phase} onLeft={onLeft} />
      {slowReconnect && (
        <div role="status" className="mb-3 rounded-2xl border border-warn px-4 py-2 text-center text-sm font-bold text-warn">
          Connection lost. Trying to reconnect… your slips are safe.
        </div>
      )}
      {view.phase === "lobby" && <Lobby view={view} session={session} />}
      {view.phase === "playing" && <GameTable view={view} session={session} skew={skew} />}
      {view.phase === "stacking" && <Stacking view={view} session={session} />}
      {view.phase === "results" && <Results view={view} session={session} />}
    </main>
  );
}
