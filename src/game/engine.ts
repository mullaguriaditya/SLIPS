/**
 * Pure state transitions for a room. Every function takes the current state
 * and returns a new one, or throws a GameError when the action is illegal.
 * The server is the only place these run.
 */
import {
  buildDeck,
  canAnnounce,
  deal,
  nextIndex,
  passSlip,
  type Rng,
  scoreStack,
  secureRng,
  shuffle,
} from "./logic.ts";
import {
  type Direction,
  type GameState,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  MIN_PLAYERS,
  type Player,
} from "./types.ts";

export class GameError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "GameError";
    this.status = status;
  }
}

const clone = <T>(value: T): T => structuredClone(value);

export function normalizeName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

export function nameKey(name: string): string {
  return normalizeName(name).toLocaleLowerCase();
}

function assertUniqueRoomNames(
  players: readonly Pick<Player, "id" | "name" | "slipName">[],
  name: string,
  slipName: string,
): void {
  if (nameKey(name) === nameKey(slipName)) {
    throw new GameError("Your player name matches your slip name. Change one of them.");
  }

  const playerConflict = players.find(
    (player) => nameKey(player.name) === nameKey(name) || nameKey(player.slipName) === nameKey(name),
  );
  if (playerConflict) {
    const usedAs = nameKey(playerConflict.name) === nameKey(name) ? "player" : "slip";
    throw new GameError(
      `"${name}" is already used as a ${usedAs} name. Choose a different player name.`,
    );
  }

  const slipConflict = players.find(
    (player) =>
      nameKey(player.name) === nameKey(slipName) || nameKey(player.slipName) === nameKey(slipName),
  );
  if (slipConflict) {
    const usedAs = nameKey(slipConflict.name) === nameKey(slipName) ? "player" : "slip";
    throw new GameError(
      `"${slipName}" is already used as a ${usedAs} name. Choose a different slip name.`,
    );
  }
}

export function validateName(raw: unknown): string {
  if (typeof raw !== "string") throw new GameError("Please enter a name");
  const name = normalizeName(raw);
  if (!name) throw new GameError("Please enter a name");
  if ([...name].length > MAX_NAME_LENGTH) {
    throw new GameError(`Names can be at most ${MAX_NAME_LENGTH} characters`);
  }
  return name;
}

function newPlayer(id: string, token: string, name: string, slipName: string): Player {
  return {
    id,
    token,
    name,
    slipName,
    hand: [],
    initialFour: false,
    total: 0,
    roundPoints: 0,
    placed: false,
  };
}

export function createRoom(args: {
  code: string;
  hostName: string;
  hostSlipName: string;
  hostId: string;
  hostToken: string;
  now: number;
}): GameState {
  const name = validateName(args.hostName);
  const slipName = validateName(args.hostSlipName);
  assertUniqueRoomNames([], name, slipName);
  return {
    code: args.code,
    hostId: args.hostId,
    phase: "lobby",
    direction: "clockwise",
    round: 0,
    players: [newPlayer(args.hostId, args.hostToken, name, slipName)],
    turn: 0,
    turnsTaken: 0,
    announcerId: null,
    stackOrder: [],
    stacked: 0,
    startedAt: null,
    announcedAt: null,
    passSeq: 0,
    lastPass: null,
    createdAt: args.now,
  };
}

export function seatOf(state: GameState, playerId: string): number {
  const i = state.players.findIndex((p) => p.id === playerId);
  if (i < 0) throw new GameError("You are not in this room", 403);
  return i;
}

/**
 * Join a room, or rejoin an existing seat using its saved token.
 */
export function joinRoom(
  state: GameState,
  args: {
    name: string;
    slipName: string;
    id: string;
    token: string;
    existingToken?: string | null;
  },
): { state: GameState; player: Player; rejoined: boolean } {
  const name = validateName(args.name);
  const slipName = validateName(args.slipName);
  const next = clone(state);
  const existing = next.players.find((p) => nameKey(p.name) === nameKey(name));

  if (existing) {
    const sameDevice = !!args.existingToken && args.existingToken === existing.token;
    if (!sameDevice) {
      throw new GameError("That name is already taken in this room");
    }
    if (nameKey(existing.slipName) !== nameKey(slipName)) {
      throw new GameError("Your saved seat has a different slip name");
    }
    return { state: next, player: existing, rejoined: true };
  }

  assertUniqueRoomNames(next.players, name, slipName);
  if (next.phase !== "lobby") throw new GameError("This game has already started");
  if (next.players.length >= MAX_PLAYERS) throw new GameError("This room is full");
  const player = newPlayer(args.id, args.token, name, slipName);
  next.players.push(player);
  return { state: next, player, rejoined: false };
}

export function removePlayer(state: GameState, actorId: string, targetId: string): GameState {
  seatOf(state, actorId);
  if (state.phase !== "lobby") throw new GameError("Players can only leave in the lobby");
  if (actorId !== targetId && actorId !== state.hostId) {
    throw new GameError("Only the host can remove players", 403);
  }
  if (targetId === state.hostId) throw new GameError("The host can't be removed");
  const next = clone(state);
  next.players = next.players.filter((p) => p.id !== targetId);
  return next;
}

export function setDirection(state: GameState, actorId: string, direction: Direction): GameState {
  if (actorId !== state.hostId) throw new GameError("Only the host can choose the direction", 403);
  if (state.phase !== "lobby") throw new GameError("The direction is fixed once the game starts");
  if (direction !== "clockwise" && direction !== "anticlockwise") {
    throw new GameError("Invalid direction");
  }
  const next = clone(state);
  next.direction = direction;
  return next;
}

function beginRound(state: GameState, rng: Rng, now: number): GameState {
  const next = clone(state);
  const n = next.players.length;
  const deck = shuffle(buildDeck(next.players.map((p) => p.slipName)), rng);
  const hands = deal(deck, n);
  next.players.forEach((p, i) => {
    p.hand = hands[i];
    p.initialFour = canAnnounce({
      hand: hands[i],
      initialFour: false,
      turnsTaken: 0,
      playerCount: n,
    }).ok;
    p.roundPoints = 0;
    p.placed = false;
  });
  next.round += 1;
  next.phase = "playing";
  next.turn = rng(n);
  next.turnsTaken = 0;
  next.announcerId = null;
  next.stackOrder = [];
  next.stacked = 0;
  next.startedAt = now;
  next.announcedAt = null;
  next.lastPass = null;
  return next;
}

export function startGame(
  state: GameState,
  actorId: string,
  now: number,
  rng: Rng = secureRng,
): GameState {
  if (actorId !== state.hostId) throw new GameError("Only the host can start the game", 403);
  if (state.phase !== "lobby") throw new GameError("The game has already started");
  if (state.players.length < MIN_PLAYERS) {
    throw new GameError(`You need at least ${MIN_PLAYERS} players to start`);
  }
  return beginRound(state, rng, now);
}

export function playAgain(
  state: GameState,
  actorId: string,
  now: number,
  rng: Rng = secureRng,
): GameState {
  if (actorId !== state.hostId) throw new GameError("Only the host can start a new round", 403);
  if (state.phase !== "results") throw new GameError("The round isn't over yet");
  return beginRound(state, rng, now);
}

export function backToLobby(state: GameState, actorId: string): GameState {
  if (actorId !== state.hostId) throw new GameError("Only the host can do that", 403);
  if (state.phase !== "results") throw new GameError("The round isn't over yet");
  const next = clone(state);
  next.phase = "lobby";
  next.players.forEach((p) => {
    p.hand = [];
    p.placed = false;
    p.roundPoints = 0;
    p.initialFour = false;
  });
  next.stackOrder = [];
  next.stacked = 0;
  next.announcerId = null;
  next.lastPass = null;
  return next;
}

export function pass(state: GameState, actorId: string, slipId: string, now: number): GameState {
  if (state.phase !== "playing") throw new GameError("The game isn't in progress");
  const seat = seatOf(state, actorId);
  if (state.turn !== seat) throw new GameError("It's not your turn", 409);
  if (typeof slipId !== "string" || !state.players[seat].hand.some((s) => s.id === slipId)) {
    throw new GameError("You don't hold that slip");
  }
  const next = clone(state);
  const n = next.players.length;
  const hands = passSlip(
    next.players.map((p) => p.hand),
    seat,
    slipId,
    next.direction,
  );
  next.players.forEach((p, i) => {
    p.hand = hands[i];
  });
  // Once you pass, any "initial four" waiting period no longer applies.
  next.players[seat].initialFour = false;
  const to = nextIndex(seat, n, next.direction);
  next.passSeq += 1;
  next.lastPass = { seq: next.passSeq, from: actorId, to: next.players[to].id, at: now };
  next.turnsTaken += 1;
  next.turn = to;
  return next;
}

export function announce(state: GameState, actorId: string, now: number): GameState {
  if (state.phase !== "playing") throw new GameError("The game isn't in progress");
  const seat = seatOf(state, actorId);
  if (state.turn !== seat) throw new GameError("You can only announce on your own turn", 409);
  const me = state.players[seat];
  const check = canAnnounce({
    hand: me.hand,
    initialFour: me.initialFour,
    turnsTaken: state.turnsTaken,
    playerCount: state.players.length,
  });
  if (!check.ok) {
    throw new GameError(
      check.reason === "not-four"
        ? "You need four matching slips to announce"
        : "Wait until every player has had one full turn before announcing",
    );
  }
  const next = clone(state);
  const points = scoreStack(seat, next.players.length, next.direction);
  next.stackOrder = [actorId];
  next.players.forEach((p) => {
    p.roundPoints = p.id === actorId ? points[0].points : 0;
  });
  next.announcerId = actorId;
  next.announcedAt = now;
  // The announcer's hand goes down first, at the bottom of the stack.
  next.players[seat].placed = true;
  next.stacked = 1;
  next.phase = "stacking";
  return finishIfStacked(next);
}

function finishIfStacked(state: GameState): GameState {
  if (state.stacked >= state.players.length) {
    state.phase = "results";
    state.players.forEach((p) => {
      p.total += p.roundPoints;
    });
  }
  return state;
}

/** Place a hand on the stack. The fastest player to place earns the next point tier. */
export function placeHand(state: GameState, actorId: string, targetId = actorId): GameState {
  if (state.phase !== "stacking") throw new GameError("Nothing to stack right now");
  seatOf(state, actorId);
  if (actorId !== targetId && actorId !== state.hostId) {
    throw new GameError("You can only place your own hand", 409);
  }
  const next = clone(state);
  const target = next.players.find((p) => p.id === targetId);
  if (!target) throw new GameError("Player not found", 404);
  if (target.placed) throw new GameError("That hand has already been placed", 409);
  target.placed = true;
  const points = 1000 - next.stacked * 100;
  target.roundPoints = points;
  next.stackOrder.push(targetId);
  next.stacked += 1;
  return finishIfStacked(next);
}

/** Host shortcut: place every remaining hand in order. */
export function placeAll(state: GameState, actorId: string): GameState {
  if (actorId !== state.hostId) throw new GameError("Only the host can do that", 403);
  if (state.phase !== "stacking") throw new GameError("Nothing to stack right now");
  const next = clone(state);
  for (const target of next.players) {
    if (next.phase !== "stacking" || target.placed) continue;
    next.stackOrder.push(target.id);
    target.placed = true;
    target.roundPoints = 1000 - next.stacked * 100;
    next.stacked += 1;
    finishIfStacked(next);
  }
  return next;
}
