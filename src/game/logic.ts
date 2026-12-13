/**
 * Pure game logic for "Slips". No I/O, no randomness hidden inside:
 * anything random takes an injectable `Rng`.
 */
import { hasFourMatching } from "./hand.ts";
import {
  type Direction,
  type Slip,
  MAX_PLAYERS,
  MIN_PLAYERS,
  SLIPS_PER_PLAYER,
} from "./types.ts";

/** Returns an integer in [0, maxExclusive). */
export type Rng = (maxExclusive: number) => number;

/** Cryptographically strong RNG used on the server so shuffles are fair. */
export const secureRng: Rng = (max) => {
  if (!Number.isSafeInteger(max) || max <= 0) throw new RangeError("max must be a positive integer");
  const range = 0x1_0000_0000;
  const limit = range - (range % max);
  const value = new Uint32Array(1);
  do {
    globalThis.crypto.getRandomValues(value);
  } while (value[0] >= limit);
  return value[0] % max;
};

/** Fisher–Yates shuffle. Returns a new array. */
export function shuffle<T>(items: readonly T[], rng: Rng = secureRng): T[] {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Builds the pile: every player writes their name on four slips. */
export function buildDeck(names: readonly string[]): Slip[] {
  const deck: Slip[] = [];
  for (const [i, name] of names.entries()) {
    for (let n = 1; n <= SLIPS_PER_PLAYER; n++) {
      deck.push({ id: `${i}-${n}`, name });
    }
  }
  return deck;
}

/** Deals four slips to each player from the (already shuffled) pile. */
export function deal(deck: readonly Slip[], playerCount: number): Slip[][] {
  if (deck.length !== playerCount * SLIPS_PER_PLAYER) {
    throw new Error("Deck size must be four slips per player");
  }
  const hands: Slip[][] = Array.from({ length: playerCount }, () => []);
  deck.forEach((slip, i) => hands[i % playerCount].push(slip));
  return hands;
}

/** Index of the seat next to `index` in the given direction. */
export function nextIndex(index: number, count: number, direction: Direction): number {
  const step = direction === "clockwise" ? 1 : -1;
  return (((index + step) % count) + count) % count;
}

/** Seat indexes in turn order starting from `start` (inclusive). */
export function turnOrderFrom(start: number, count: number, direction: Direction): number[] {
  const order: number[] = [];
  let cur = start;
  for (let i = 0; i < count; i++) {
    order.push(cur);
    cur = nextIndex(cur, count, direction);
  }
  return order;
}

export { hasFourMatching, matchingFourName } from "./hand.ts";

export type AnnounceCheck =
  | { ok: true }
  | { ok: false; reason: "not-four" | "wait-for-round" };

/**
 * Announce rule: you need four matching slips, and if they came from the
 * initial deal you must wait until every player has had one full turn.
 * (`turnsTaken` counts passes made so far this round.)
 */
export function canAnnounce(input: {
  hand: readonly Slip[];
  initialFour: boolean;
  turnsTaken: number;
  playerCount: number;
}): AnnounceCheck {
  if (!hasFourMatching(input.hand)) return { ok: false, reason: "not-four" };
  if (input.initialFour && input.turnsTaken < input.playerCount) {
    return { ok: false, reason: "wait-for-round" };
  }
  return { ok: true };
}

/** Points for each stack position, bottom first: 1000, 900, ... */
export function stackPoints(playerCount: number): number[] {
  if (playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) {
    throw new Error(`Player count must be ${MIN_PLAYERS}-${MAX_PLAYERS}`);
  }
  return Array.from({ length: playerCount }, (_, i) => 1000 - i * 100);
}

/**
 * Stack order (bottom to top) is turn order from the announcer.
 * Returns seat indexes with their points.
 */
export function scoreStack(
  announcerIndex: number,
  playerCount: number,
  direction: Direction,
): { seat: number; points: number }[] {
  const points = stackPoints(playerCount);
  return turnOrderFrom(announcerIndex, playerCount, direction).map((seat, i) => ({
    seat,
    points: points[i],
  }));
}

/** Moves one slip from one hand to the next player's hand. Returns new hands. */
export function passSlip(
  hands: readonly (readonly Slip[])[],
  from: number,
  slipId: string,
  direction: Direction,
): Slip[][] {
  const slip = hands[from].find((s) => s.id === slipId);
  if (!slip) throw new Error("Slip not in hand");
  const to = nextIndex(from, hands.length, direction);
  return hands.map((hand, i) => {
    if (i === from) return hand.filter((s) => s.id !== slipId);
    if (i === to) return [...hand, slip];
    return hand.slice();
  });
}
