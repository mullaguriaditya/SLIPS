"use client";

import { useId } from "react";

const IDEAS = ["Mango", "Panda", "Kiwi", "Fox", "Peach", "Otter", "Lemon", "Koala", "Plum", "Owl", "Cherry", "Zebra"];

function isNameTaken(name: string, takenNames: string[]): boolean {
  const normalize = (value: string) => value.replace(/\s+/g, " ").trim().toLocaleLowerCase();
  return takenNames.some((taken) => normalize(taken) === normalize(name));
}

export function getNameConflict(
  name: string,
  kind: "player" | "slip",
  playerNames: string[],
  slipNames: string[],
  otherName: string,
): string | null {
  if (!name.trim()) return null;
  if (isNameTaken(name, [otherName])) {
    return kind === "player"
      ? "This matches your slip name. Change the player name."
      : "This matches your player name. Change the slip name.";
  }
  if (isNameTaken(name, playerNames)) {
    return `"${name.trim()}" is already used as a player name. Choose a different ${kind} name.`;
  }
  if (isNameTaken(name, slipNames)) {
    return `"${name.trim()}" is already used as a slip name. Choose a different ${kind} name.`;
  }
  return null;
}

export function NameField({
  value,
  onChange,
  kind,
  label = "Player name",
  hint,
  playerNames = [],
  slipNames = [],
  otherName = "",
}: {
  value: string;
  onChange: (v: string) => void;
  kind: "player" | "slip";
  label?: string;
  hint?: string;
  playerNames?: string[];
  slipNames?: string[];
  otherName?: string;
}) {
  const id = useId();
  const conflict = getNameConflict(value, kind, playerNames, slipNames, otherName);
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-extrabold">
        {label} {hint && <span className="font-medium text-soft">({hint})</span>}
      </label>
      <input
        id={id}
        className="input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={14}
        autoComplete="off"
        autoCapitalize="words"
        spellCheck={false}
        placeholder={label === "Slip name" ? "e.g. Lemon" : "e.g. Alex"}
        aria-invalid={!!conflict}
        required
      />
      <div className="flex flex-wrap gap-1.5" aria-label="Name ideas">
        {IDEAS.slice(0, 8).map((idea) => {
          const ideaConflict = getNameConflict(idea, kind, playerNames, slipNames, otherName);
          return (
            <button
              key={idea}
              type="button"
              className="min-h-9 rounded-full border border-line bg-cardsolid px-3 text-sm font-bold enabled:hover:border-accent disabled:cursor-not-allowed disabled:opacity-50"
              disabled={!!ideaConflict}
              title={ideaConflict ?? undefined}
              onClick={() => onChange(idea)}
            >
              {ideaConflict ? `${idea} (taken)` : idea}
            </button>
          );
        })}
      </div>
      {conflict && (
        <p className="m-0 text-sm font-bold text-bad" role="status">
          {conflict}
        </p>
      )}
    </div>
  );
}
