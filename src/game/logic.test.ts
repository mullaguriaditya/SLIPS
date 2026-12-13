import { describe, expect, it } from "vitest";
import {
  buildDeck,
  canAnnounce,
  deal,
  hasFourMatching,
  nextIndex,
  passSlip,
  scoreStack,
  shuffle,
  stackPoints,
  turnOrderFrom,
} from "./logic";
import type { Slip } from "./types";

const slips = (name: string, count = 4): Slip[] =>
  Array.from({ length: count }, (_, i) => ({ id: `${name}-${i}`, name }));

describe("shuffle / deck / deal", () => {
  it("builds four slips per player", () => {
    const deck = buildDeck(["A", "B", "C", "D"]);
    expect(deck).toHaveLength(16);
    expect(new Set(deck.map((s) => s.id)).size).toBe(16);
    expect(deck.filter((s) => s.name === "B")).toHaveLength(4);
  });

  it("shuffles without losing or duplicating slips, and does not mutate input", () => {
    const deck = buildDeck(["A", "B", "C"]);
    const copy = deck.slice();
    let seed = 7;
    const rng = (max: number) => {
      seed = (seed * 16807) % 2147483647;
      return seed % max;
    };
    const shuffled = shuffle(deck, rng);
    expect(deck).toEqual(copy);
    expect(shuffled.map((s) => s.id).sort()).toEqual(deck.map((s) => s.id).sort());
    expect(shuffled).not.toEqual(deck);
  });

  it("deals four slips to each player using the whole pile", () => {
    for (let n = 3; n <= 10; n++) {
      const deck = buildDeck(Array.from({ length: n }, (_, i) => `P${i}`));
      const hands = deal(shuffle(deck), n);
      expect(hands).toHaveLength(n);
      hands.forEach((h) => expect(h).toHaveLength(4));
      expect(hands.flat()).toHaveLength(n * 4);
    }
  });

  it("rejects a deck of the wrong size", () => {
    expect(() => deal(buildDeck(["A", "B"]), 3)).toThrow();
  });
});

describe("turn order", () => {
  it("goes up by one clockwise and wraps", () => {
    expect(nextIndex(0, 4, "clockwise")).toBe(1);
    expect(nextIndex(3, 4, "clockwise")).toBe(0);
  });

  it("goes down by one anticlockwise and wraps", () => {
    expect(nextIndex(3, 4, "anticlockwise")).toBe(2);
    expect(nextIndex(0, 4, "anticlockwise")).toBe(3);
  });

  it("lists a full turn order in both directions", () => {
    expect(turnOrderFrom(2, 5, "clockwise")).toEqual([2, 3, 4, 0, 1]);
    expect(turnOrderFrom(2, 5, "anticlockwise")).toEqual([2, 1, 0, 4, 3]);
  });
});

describe("passing", () => {
  const hands = [slips("A"), slips("B"), slips("C")];

  it("gives the slip to the next player clockwise and takes nothing back", () => {
    const out = passSlip(hands, 0, "A-1", "clockwise");
    expect(out[0]).toHaveLength(3);
    expect(out[1]).toHaveLength(5);
    expect(out[1].at(-1)?.id).toBe("A-1");
    expect(out[2]).toHaveLength(4);
  });

  it("gives the slip to the next player anticlockwise", () => {
    const out = passSlip(hands, 0, "A-1", "anticlockwise");
    expect(out[2].at(-1)?.id).toBe("A-1");
    expect(out[1]).toHaveLength(4);
  });

  it("does not mutate the input hands", () => {
    passSlip(hands, 0, "A-1", "clockwise");
    expect(hands[0]).toHaveLength(4);
  });

  it("rejects a slip that isn't in the hand", () => {
    expect(() => passSlip(hands, 0, "B-1", "clockwise")).toThrow();
  });
});

describe("announce check", () => {
  it("needs four matching slips", () => {
    expect(hasFourMatching(slips("A"))).toBe(true);
    expect(hasFourMatching([...slips("A", 3), ...slips("B", 1)])).toBe(false);
    // A receiver briefly holds five slips; four matching among them counts.
    expect(hasFourMatching([...slips("A", 4), ...slips("B", 1)])).toBe(true);
    expect(
      canAnnounce({ hand: [...slips("A", 3), ...slips("B", 1)], initialFour: false, turnsTaken: 9, playerCount: 4 }),
    ).toEqual({ ok: false, reason: "not-four" });
  });

  it("lets you announce straight away when the four were completed during play", () => {
    expect(
      canAnnounce({ hand: slips("A"), initialFour: false, turnsTaken: 2, playerCount: 4 }),
    ).toEqual({ ok: true });
  });

  it("makes an initial-deal four wait for a full round of turns", () => {
    for (let taken = 0; taken < 4; taken++) {
      expect(
        canAnnounce({ hand: slips("A"), initialFour: true, turnsTaken: taken, playerCount: 4 }),
      ).toEqual({ ok: false, reason: "wait-for-round" });
    }
    expect(
      canAnnounce({ hand: slips("A"), initialFour: true, turnsTaken: 4, playerCount: 4 }),
    ).toEqual({ ok: true });
  });
});

describe("scoring", () => {
  const expectedBottom: Record<number, number> = {
    3: 800,
    4: 700,
    5: 600,
    6: 500,
    7: 400,
    8: 300,
    9: 200,
    10: 100,
  };

  for (let n = 3; n <= 10; n++) {
    it(`scores ${n} players from 1000 down to ${expectedBottom[n]}`, () => {
      const pts = stackPoints(n);
      expect(pts).toHaveLength(n);
      expect(pts[0]).toBe(1000);
      expect(pts.at(-1)).toBe(expectedBottom[n]);
      pts.slice(1).forEach((p, i) => expect(pts[i] - p).toBe(100));
    });
  }

  it("rejects unsupported player counts", () => {
    expect(() => stackPoints(2)).toThrow();
    expect(() => stackPoints(11)).toThrow();
  });

  it("stacks from the announcer in turn order, clockwise", () => {
    expect(scoreStack(2, 4, "clockwise")).toEqual([
      { seat: 2, points: 1000 },
      { seat: 3, points: 900 },
      { seat: 0, points: 800 },
      { seat: 1, points: 700 },
    ]);
  });

  it("stacks from the announcer in turn order, anticlockwise", () => {
    expect(scoreStack(1, 3, "anticlockwise")).toEqual([
      { seat: 1, points: 1000 },
      { seat: 0, points: 900 },
      { seat: 2, points: 800 },
    ]);
  });
});
