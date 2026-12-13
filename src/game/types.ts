export type Direction = "clockwise" | "anticlockwise";
export type Phase = "lobby" | "playing" | "stacking" | "results";

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 10;
export const SLIPS_PER_PLAYER = 4;
export const MAX_NAME_LENGTH = 14;

export interface Slip {
  /** Unique per slip, e.g. "mango-2". */
  id: string;
  /** The name written on the slip. */
  name: string;
}

export interface Player {
  id: string;
  /** Secret used to authenticate this player's requests. Never sent to clients. */
  token: string;
  name: string;
  slipName: string;
  hand: Slip[];
  /** True if the player was dealt four matching slips and hasn't passed since. */
  initialFour: boolean;
  /** Cumulative score across rounds. */
  total: number;
  /** Points won in the current round (0 until the round is announced). */
  roundPoints: number;
  /** Whether this player's hand has been placed on the stack. */
  placed: boolean;
}

export interface LastPass {
  seq: number;
  from: string;
  to: string;
  at: number;
}

export interface GameState {
  code: string;
  hostId: string;
  phase: Phase;
  direction: Direction;
  round: number;
  /** Seat order == join order. Clockwise goes from seat i to seat i + 1. */
  players: Player[];
  /** Index (into players) of whoever's turn it is. */
  turn: number;
  /** Number of passes made this round. */
  turnsTaken: number;
  announcerId: string | null;
  /** Player ids, bottom of the stack first. */
  stackOrder: string[];
  /** How many hands have been placed on the stack so far. */
  stacked: number;
  startedAt: number | null;
  announcedAt: number | null;
  passSeq: number;
  lastPass: LastPass | null;
  createdAt: number;
}
