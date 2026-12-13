import { describe, expect, it } from "vitest";
import {
  announce,
  createRoom,
  GameError,
  joinRoom,
  pass,
  placeAll,
  placeHand,
  playAgain,
  setDirection,
  startGame,
} from "./engine";
import type { GameState, Slip } from "./types";

const NOW = 1_000;
const slips = (name: string, count = 4): Slip[] =>
  Array.from({ length: count }, (_, i) => ({ id: `${name}-${i}`, name }));

function lobby(names: string[]): GameState {
  let state = createRoom({
    code: "ABC234",
    hostName: names[0],
    hostSlipName: "Slip 0",
    hostId: "p0",
    hostToken: "t0",
    now: NOW,
  });
  names.slice(1).forEach((name, i) => {
    state = joinRoom(state, {
      name,
      slipName: `Slip ${i + 1}`,
      id: `p${i + 1}`,
      token: `t${i + 1}`,
    }).state;
  });
  return state;
}

/** A started 4-player game with fully controlled hands. */
function rigged(hands: Slip[][], turn = 0, direction: "clockwise" | "anticlockwise" = "clockwise") {
  const state = startGame(lobby(["Apple", "Bear", "Cat", "Dog"]), "p0", NOW, () => 0);
  state.direction = direction;
  state.turn = turn;
  state.players.forEach((p, i) => {
    p.hand = hands[i];
    p.initialFour = hands[i].every((s) => s.name === hands[i][0].name);
  });
  return state;
}

const mixed = (): Slip[][] => [
  [...slips("Apple", 2), ...slips("Bear", 2)],
  [...slips("Bear", 2).map((s) => ({ ...s, id: s.id + "x" })), ...slips("Cat", 2)],
  [...slips("Cat", 2).map((s) => ({ ...s, id: s.id + "y" })), ...slips("Dog", 2)],
  [...slips("Dog", 2).map((s) => ({ ...s, id: s.id + "z" })), ...slips("Apple", 2).map((s) => ({ ...s, id: s.id + "z" }))],
];

describe("lobby", () => {
  it("enforces unique player and slip names and max players", () => {
    const state = lobby(["Apple", "Bear"]);
    expect(() =>
      joinRoom(state, { name: " apple ", slipName: "New slip", id: "x", token: "x" }),
    ).toThrow(GameError);
    expect(() =>
      joinRoom(state, { name: "Kiwi", slipName: "apple", id: "x", token: "x" }),
    ).toThrow(/already used as a player name.*different slip name/);
    expect(() =>
      joinRoom(state, { name: "Kiwi", slipName: "Slip 1", id: "x", token: "x" }),
    ).toThrow(/already used as a slip name.*different slip name/);
    expect(() =>
      joinRoom(state, { name: "Kiwi", slipName: "Kiwi", id: "x", token: "x" }),
    ).toThrow(/matches your slip name/);
    let full = lobby(["P0"]);
    for (let i = 1; i < 10; i++) {
      full = joinRoom(full, { name: `P${i}`, slipName: `Slip ${i}`, id: `q${i}`, token: "t" }).state;
    }
    expect(full.players).toHaveLength(10);
    expect(() =>
      joinRoom(full, { name: "Extra", slipName: "Slip extra", id: "q", token: "t" }),
    ).toThrow(/full/);
  });

  it("lets the same device rejoin but prevents another device reusing a taken name", () => {
    const state = lobby(["Apple", "Bear", "Cat"]);
    const same = joinRoom(state, {
      name: "Bear",
      slipName: "Slip 1",
      id: "n",
      token: "new",
      existingToken: "t1",
    });
    expect(same.rejoined).toBe(true);
    expect(same.player.id).toBe("p1");
    expect(() =>
      joinRoom(state, { name: "Bear", slipName: "Slip 1", id: "n", token: "new" }),
    ).toThrow();
  });

  it("needs 3 players and the host to start, and fixes direction afterwards", () => {
    const two = lobby(["Apple", "Bear"]);
    expect(() => startGame(two, "p0", NOW)).toThrow(/at least 3/);
    const three = lobby(["Apple", "Bear", "Cat"]);
    expect(() => startGame(three, "p1", NOW)).toThrow(/host/);
    expect(() => setDirection(three, "p1", "anticlockwise")).toThrow(/host/);
    const started = startGame(setDirection(three, "p0", "anticlockwise"), "p0", NOW);
    expect(started.phase).toBe("playing");
    expect(started.direction).toBe("anticlockwise");
    expect(() => setDirection(started, "p0", "clockwise")).toThrow();
  });

  it("deals four slips each and keeps the pile complete", () => {
    const started = startGame(lobby(["Apple", "Bear", "Cat", "Dog", "Eel"]), "p0", NOW);
    started.players.forEach((p) => expect(p.hand).toHaveLength(4));
    const dealtNames = started.players.flatMap((p) => p.hand.map((slip) => slip.name)).sort();
    const expectedNames = started.players.flatMap((p) => Array(4).fill(p.slipName)).sort();
    expect(dealtNames).toEqual(expectedNames);
    expect(started.players.every((p) => p.name !== p.slipName)).toBe(true);
  });
});

describe("passing", () => {
  it("rejects passing out of turn and passing a slip you don't hold", () => {
    const state = rigged(mixed(), 0);
    expect(() => pass(state, "p1", state.players[1].hand[0].id, NOW)).toThrow(/not your turn/);
    expect(() => pass(state, "p0", "nope", NOW)).toThrow(/hold/);
  });

  it("passes clockwise and advances the turn", () => {
    const state = rigged(mixed(), 3);
    const slipId = state.players[3].hand[0].id;
    const next = pass(state, "p3", slipId, NOW + 5);
    expect(next.turn).toBe(0);
    expect(next.players[0].hand).toHaveLength(5);
    expect(next.players[3].hand).toHaveLength(3);
    expect(next.lastPass).toMatchObject({ from: "p3", to: "p0", seq: 1 });
    expect(next.turnsTaken).toBe(1);
  });

  it("passes anticlockwise and advances the turn", () => {
    const state = rigged(mixed(), 0, "anticlockwise");
    const slipId = state.players[0].hand[0].id;
    const next = pass(state, "p0", slipId, NOW);
    expect(next.turn).toBe(3);
    expect(next.players[3].hand.map((s) => s.id)).toContain(slipId);
  });

  it("leaves the passer with 3 slips and the receiver with 5 until their own turn", () => {
    const state = rigged(mixed(), 0);
    const next = pass(state, "p0", state.players[0].hand[0].id, NOW);
    expect(next.players.map((p) => p.hand.length)).toEqual([3, 5, 4, 4]);
  });
});

describe("announcing", () => {
  it("rejects announcing without four matching slips", () => {
    const state = rigged(mixed(), 0);
    expect(() => announce(state, "p0", NOW)).toThrow(/four matching/);
  });

  it("rejects announcing out of turn", () => {
    const hands = mixed();
    hands[1] = slips("Bear");
    const state = rigged(hands, 0);
    expect(() => announce(state, "p1", NOW)).toThrow(/own turn/);
  });

  it("makes an initial-deal four wait for a full round", () => {
    const hands = mixed();
    hands[0] = slips("Apple");
    let state = rigged(hands, 0);
    expect(() => announce(state, "p0", NOW)).toThrow(/full turn/);
    // The holder must pass; later completion during play needs no wait.
    state = pass(state, "p0", "Apple-0", NOW);
    expect(state.players[0].initialFour).toBe(false);
  });

  it("allows an initial-deal four after every player has had a turn", () => {
    const hands = mixed();
    hands[0] = slips("Apple");
    const state = rigged(hands, 0);
    state.turnsTaken = 4;
    state.players[0].initialFour = true;
    expect(announce(state, "p0", NOW).phase).toBe("stacking");
  });

  it("lets a four completed during play announce on the holder's turn", () => {
    const hands = mixed();
    hands[2] = slips("Cat");
    const state = rigged(hands, 2);
    state.players[2].initialFour = false;
    state.turnsTaken = 1;
    const after = announce(state, "p2", NOW);
    expect(after.phase).toBe("stacking");
    expect(after.announcerId).toBe("p2");
    expect(after.stackOrder).toEqual(["p2"]);
    expect(after.stacked).toBe(1);
    expect(() => pass(after, "p3", "x", NOW)).toThrow();
  });

  it("gives the announcer 1000 and scores the remaining hands by placement speed", () => {
    const hands = mixed();
    hands[2] = slips("Cat");
    const state = rigged(hands, 2, "anticlockwise");
    state.players[2].initialFour = false;
    let s = announce(state, "p2", NOW);
    expect(s.stackOrder).toEqual(["p2"]);
    s = placeHand(s, "p0");
    expect(s.stackOrder).toEqual(["p2", "p0"]);
    s = placeHand(s, "p1");
    s = placeHand(s, "p3");
    expect(s.phase).toBe("results");
    expect(Object.fromEntries(s.players.map((p) => [p.id, p.total]))).toEqual({
      p2: 1000,
      p0: 900,
      p1: 800,
      p3: 700,
    });
  });

  it("allows players to place in any order", () => {
    const hands = mixed();
    hands[2] = slips("Cat");
    const state = rigged(hands, 2);
    state.players[2].initialFour = false;
    state.turnsTaken = 1;
    let s = announce(state, "p2", NOW);
    s = placeHand(s, "p3");
    s = placeHand(s, "p0");
    s = placeHand(s, "p1");
    expect(s.phase).toBe("results");
    expect(s.stackOrder).toEqual(["p2", "p3", "p0", "p1"]);
  });

  it("allows the host to place any remaining hand", () => {
    const hands = mixed();
    hands[2] = slips("Cat");
    const state = rigged(hands, 2);
    state.players[2].initialFour = false;
    state.turnsTaken = 1;
    let s = announce(state, "p2", NOW);
    s = placeHand(s, "p0", "p1");
    expect(s.stackOrder).toEqual(["p2", "p1"]);
    s = placeHand(s, "p3");
    s = placeHand(s, "p0");
    expect(s.phase).toBe("results");
  });

  it("lets the host place hands for others and carries scores over rounds", () => {
    const hands = mixed();
    hands[0] = slips("Apple");
    const state = rigged(hands, 0);
    state.turnsTaken = 4;
    let s = placeAll(announce(state, "p0", NOW), "p0");
    expect(s.phase).toBe("results");
    s = playAgain(s, "p0", NOW + 1, () => 0);
    expect(s.phase).toBe("playing");
    expect(s.round).toBe(2);
    expect(s.players.find((p) => p.id === "p0")!.total).toBe(1000);
    expect(s.players.every((p) => p.roundPoints === 0 && !p.placed)).toBe(true);
  });
});
