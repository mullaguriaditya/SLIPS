"use client";

import { useEffect, useState } from "react";
import {
  ApiError,
  joinRoom,
  loadSavedName,
  loadSavedSlipName,
  saveSession,
  type Session,
} from "@/lib/client";
import { useRoomNames } from "@/lib/useRoomNames";
import { getNameConflict, NameField } from "./NameField";

/** Shown when you open a room link without a saved seat. */
export function JoinGate({
  code,
  onJoined,
  onNavigateHome,
}: {
  code: string;
  onJoined: (s: Session) => void;
  onNavigateHome: () => void;
}) {
  const [name, setName] = useState("");
  const [slipName, setSlipName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { names, loaded: namesLoaded, error: namesError } = useRoomNames(code);

  useEffect(() => {
    setName(loadSavedName());
    setSlipName(loadSavedSlipName());
  }, []);

  const playerNameConflict = getNameConflict(name, "player", names.playerNames, names.slipNames, slipName);
  const slipNameConflict = getNameConflict(slipName, "slip", names.playerNames, names.slipNames, name);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session = await joinRoom(code, name, slipName);
      saveSession(session);
      onJoined(session);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't join the room");
      setBusy(false);
    }
  };

  return (
    <main className="grid min-h-[100svh] place-items-center p-4">
      <form onSubmit={submit} className="card flex w-full max-w-md flex-col gap-4 p-6 sm:p-8">
        <div className="text-center">
          <p className="m-0 text-sm font-extrabold uppercase tracking-widest text-soft">Join room</p>
          <h1 className="m-0 font-mono text-4xl font-extrabold tracking-[0.25em]">{code.toUpperCase()}</h1>
        </div>
        <NameField
          value={name}
          onChange={setName}
          label="Player name"
          hint="shown by your seat"
          kind="player"
          playerNames={names.playerNames}
          slipNames={names.slipNames}
          otherName={slipName}
        />
        <NameField
          value={slipName}
          onChange={setSlipName}
          label="Slip name"
          hint="written on your four slips"
          kind="slip"
          playerNames={names.playerNames}
          slipNames={names.slipNames}
          otherName={name}
        />
        <p className="m-0 text-center text-xs text-soft">
          Player and slip names must be different and unique in this room. To return to your seat, use the same
          browser with its saved session.
        </p>
        {!namesLoaded && (
          <p role="status" className="m-0 text-center text-sm text-soft">
            {namesError ?? "Checking names in this room…"}
          </p>
        )}
        {error && (
          <p role="alert" className="m-0 text-center text-sm font-bold text-bad">
            {error}
          </p>
        )}
        <button
          type="submit"
          className="btn btn-primary !min-h-14 text-lg"
          disabled={Boolean(
            busy ||
            !namesLoaded ||
            !name.trim() ||
            !slipName.trim() ||
            playerNameConflict ||
            slipNameConflict,
          )}
        >
          {busy ? "Joining…" : "Take a seat"}
        </button>
        <button
          type="button"
          className="text-center text-sm font-bold text-soft underline"
          onClick={onNavigateHome}
        >
          Back to home
        </button>
      </form>
    </main>
  );
}
