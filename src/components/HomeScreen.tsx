"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ApiError,
  createRoom,
  joinRoom,
  loadSavedName,
  loadSavedSlipName,
  saveSession,
} from "@/lib/client";
import { useRoomNames } from "@/lib/useRoomNames";
import { getNameConflict, NameField } from "./NameField";

export function HomeScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<"create" | "join">("create");
  const [name, setName] = useState("");
  const [slipName, setSlipName] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { names: takenNames, loaded: namesLoaded, error: namesError } = useRoomNames(
    mode === "join" && code.length === 6 ? code : null,
  );

  useEffect(() => {
    setName(loadSavedName());
    setSlipName(loadSavedSlipName());
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session =
        mode === "create"
          ? await createRoom(name, slipName)
          : await joinRoom(code, name, slipName);
      saveSession(session);
      router.push(`/room/${session.code}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
      setBusy(false);
    }
  };

  const playerNames = mode === "join" ? takenNames.playerNames : [];
  const slipNames = mode === "join" ? takenNames.slipNames : [];
  const playerNameConflict = getNameConflict(name, "player", playerNames, slipNames, slipName);
  const slipNameConflict = getNameConflict(slipName, "slip", playerNames, slipNames, name);
  const ready =
    name.trim().length > 0 &&
    slipName.trim().length > 0 &&
    !playerNameConflict &&
    !slipNameConflict &&
    (mode === "create" || code.length === 6);

  return (
    <main className="mx-auto grid min-h-[100svh] w-full max-w-5xl items-center gap-8 px-4 py-8 md:grid-cols-2 md:gap-12">
      <section className="flex flex-col items-center gap-4 text-center md:items-start md:text-left">
        <div className="relative h-32 w-44 sm:h-40 sm:w-56" aria-hidden>
          {["Mango", "Panda", "Kiwi", "Mango"].map((n, i) => (
            <span
              key={i}
              className="paper pop-in absolute grid place-items-center"
              style={{
                width: "5.2rem",
                height: "6.6rem",
                left: `${i * 2.4}rem`,
                top: `${(i % 2) * 0.6}rem`,
                transform: `rotate(${(i - 1.5) * 9}deg)`,
                animationDelay: `${i * 90}ms`,
                filter: "drop-shadow(0 6px 6px rgba(60,35,10,.35))",
                fontFamily: '"Segoe Print", "Bradley Hand", cursive',
                fontWeight: 700,
                fontSize: "1.6rem",
                color: "var(--pen)",
              }}
            >
              {n}
            </span>
          ))}
        </div>
        <h1 className="m-0 text-5xl font-extrabold tracking-tight sm:text-6xl">Slips</h1>
        <p className="m-0 max-w-md text-lg text-soft">
          Choose a player name and a different name for your slips. Then pass them around and be first to
          collect four that match.
        </p>
        <ul className="m-0 flex list-none flex-wrap justify-center gap-2 p-0 text-sm font-bold md:justify-start">
          {["3–10 players", "Real-time", "Works on any screen"].map((t) => (
            <li key={t} className="rounded-full border border-line bg-card px-3 py-1">
              {t}
            </li>
          ))}
        </ul>
      </section>

      <form onSubmit={submit} className="card flex flex-col gap-4 p-5 sm:p-7" aria-label="Create or join a room">
        <div
          role="tablist"
          aria-label="Create or join"
          className="grid grid-cols-2 gap-1.5 rounded-2xl bg-black/5 p-1.5 dark:bg-white/5"
        >
          {(["create", "join"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              className={`btn !min-h-12 ${mode === m ? "btn-primary" : "btn-secondary !border-transparent !bg-transparent"}`}
              onClick={() => {
                setMode(m);
                setError(null);
              }}
            >
              {m === "create" ? "Create a room" : "Join a room"}
            </button>
          ))}
        </div>

        <NameField
          value={name}
          onChange={setName}
          label="Player name"
          hint="shown by your seat"
          kind="player"
          playerNames={playerNames}
          slipNames={slipNames}
          otherName={slipName}
        />
        <NameField
          value={slipName}
          onChange={setSlipName}
          label="Slip name"
          hint="written on your four slips"
          kind="slip"
          playerNames={playerNames}
          slipNames={slipNames}
          otherName={name}
        />

        {mode === "join" && code.length === 6 && !namesLoaded && (
          <p role="status" className="m-0 text-center text-sm text-soft">
            {namesError ?? "Checking names in this room…"}
          </p>
        )}

        {mode === "join" && (
          <div className="flex flex-col gap-2">
            <label htmlFor="team-code" className="text-sm font-extrabold">
              Team code
            </label>
            <input
              id="team-code"
              className="input text-center font-mono text-2xl font-extrabold uppercase tracking-[0.35em]"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6))}
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              placeholder="ABC234"
              maxLength={6}
              required
            />
          </div>
        )}

        {error && (
          <p role="alert" className="m-0 rounded-xl border border-bad px-3 py-2 text-center text-sm font-bold text-bad">
            {error}
          </p>
        )}

        <button
          type="submit"
          className="btn btn-primary !min-h-14 text-lg"
          disabled={busy || !ready || (mode === "join" && !namesLoaded)}
        >
          {busy ? "One moment…" : mode === "create" ? "Create room" : "Join room"}
        </button>
        <p className="m-0 text-center text-xs text-soft">
          {mode === "create"
            ? "You'll get a 6-character code to share. Player and slip names must be distinct and unique in the room."
            : "Names must be unique in a room. Reopen it in the same browser to recover your saved seat."}
        </p>
      </form>
    </main>
  );
}
