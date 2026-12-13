import { describe, expect, it } from "vitest";
import { getNameConflict } from "./NameField";

describe("name field conflict messages", () => {
  it("explains when a player's two fields match", () => {
    expect(getNameConflict("Mango", "player", [], [], "mango")).toBe(
      "This matches your slip name. Change the player name.",
    );
    expect(getNameConflict("Mango", "slip", [], [], "mango")).toBe(
      "This matches your player name. Change the slip name.",
    );
  });

  it("identifies which room label is already in use", () => {
    expect(getNameConflict("Mango", "player", ["Mango"], ["Kiwi"], "")).toBe(
      '"Mango" is already used as a player name. Choose a different player name.',
    );
    expect(getNameConflict("Kiwi", "slip", ["Mango"], ["Kiwi"], "")).toBe(
      '"Kiwi" is already used as a slip name. Choose a different slip name.',
    );
  });

  it("accepts a distinct player and slip name", () => {
    expect(getNameConflict("Mango", "player", ["Panda"], ["Kiwi"], "Kiwi")).toBeNull();
  });
});
