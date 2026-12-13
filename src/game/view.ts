/**
 * Converts the authoritative state into what one specific player is allowed
 * to see. Other players' slips are never included (only counts), except for
 * hands that have been placed face-up on the stack.
 */
import { canAnnounce, stackPoints } from "./logic.ts";
import {
  type Direction,
  type LastPass,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type GameState,
  type Phase,
  type Slip,
} from "./types.ts";

export interface PlayerView {
  id: string;
  name: string;
  slipName: string;
  seat: number;
  count: number;
  online: boolean;
  isHost: boolean;
  total: number;
  roundPoints: number;
  placed: boolean;
  /** Only set once the hand has been placed on the stack. */
  hand: Slip[] | null;
}

export interface RoomView {
  code: string;
  phase: Phase;
  direction: Direction;
  round: number;
  version: number;
  minPlayers: number;
  maxPlayers: number;
  meId: string;
  hostId: string;
  hand: Slip[];
  players: PlayerView[];
  turnId: string | null;
  turnsTaken: number;
  announcerId: string | null;
  stackOrder: string[];
  stacked: number;
  points: number[];
  startedAt: number | null;
  announcedAt: number | null;
  lastPass: LastPass | null;
  announce: { ok: boolean; reason?: "not-four" | "wait-for-round" };
}

export function toView(
  state: GameState,
  viewerId: string,
  version: number,
  isOnline: (playerId: string) => boolean,
): RoomView {
  const n = state.players.length;
  const me = state.players.find((p) => p.id === viewerId);
  const playing = state.phase === "playing";
  const announce =
    me && playing
      ? canAnnounce({
          hand: me.hand,
          initialFour: me.initialFour,
          turnsTaken: state.turnsTaken,
          playerCount: n,
        })
      : ({ ok: false, reason: "not-four" } as const);

  return {
    code: state.code,
    phase: state.phase,
    direction: state.direction,
    round: state.round,
    version,
    minPlayers: MIN_PLAYERS,
    maxPlayers: MAX_PLAYERS,
    meId: viewerId,
    hostId: state.hostId,
    hand: me ? me.hand : [],
    players: state.players.map((p, seat) => ({
      id: p.id,
      name: p.name,
      slipName: p.slipName,
      seat,
      count: p.hand.length,
      online: p.id === viewerId || isOnline(p.id),
      isHost: p.id === state.hostId,
      total: p.total,
      roundPoints: p.roundPoints,
      placed: p.placed,
      hand: p.placed && state.phase !== "lobby" ? p.hand : null,
    })),
    turnId: playing ? (state.players[state.turn]?.id ?? null) : null,
    turnsTaken: state.turnsTaken,
    announcerId: state.announcerId,
    stackOrder: state.stackOrder,
    stacked: state.stacked,
    points: n >= MIN_PLAYERS && n <= MAX_PLAYERS ? stackPoints(n) : [],
    startedAt: state.startedAt,
    announcedAt: state.announcedAt,
    lastPass: state.lastPass,
    announce,
  };
}
