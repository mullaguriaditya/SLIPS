import { SLIPS_PER_PLAYER, type Slip } from "./types.ts";

/**
 * Returns the name written on a complete set of four matching slips in this
 * hand, or null. A hand can briefly hold five slips (the receiver of a pass
 * holds one extra until their own turn), so we count by name.
 */
export function matchingFourName(hand: readonly Slip[]): string | null {
  const counts = new Map<string, number>();
  for (const slip of hand) {
    const c = (counts.get(slip.name) ?? 0) + 1;
    counts.set(slip.name, c);
    if (c >= SLIPS_PER_PLAYER) return slip.name;
  }
  return null;
}

export function hasFourMatching(hand: readonly Slip[]): boolean {
  return matchingFourName(hand) !== null;
}
