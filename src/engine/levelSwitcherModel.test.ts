import { describe, expect, it } from "vitest";
import type { Level } from "sweethome3dts/SweetHome3D";
import {
  buildLevelOptions,
  findSelectedLevelIndex,
  isLevelSwitcherVisible,
} from "./levelSwitcherModel.ts";

function mockLevel(name: string): Level {
  return { getName: () => name } as Level;
}

describe("isLevelSwitcherVisible", () => {
  it("is false for a single-level plan", () => {
    expect(isLevelSwitcherVisible([mockLevel("Ground floor")])).toBe(false);
  });

  it("is false for an empty level list", () => {
    expect(isLevelSwitcherVisible([])).toBe(false);
  });

  it("is true once a plan has more than one level", () => {
    expect(isLevelSwitcherVisible([mockLevel("Ground floor"), mockLevel("1st floor")])).toBe(true);
  });
});

describe("buildLevelOptions", () => {
  it("maps each level to its name and index, in order", () => {
    const levels = [mockLevel("Basement"), mockLevel("Ground floor"), mockLevel("Attic")];
    expect(buildLevelOptions(levels)).toEqual([
      { index: 0, name: "Basement" },
      { index: 1, name: "Ground floor" },
      { index: 2, name: "Attic" },
    ]);
  });
});

describe("findSelectedLevelIndex", () => {
  it("finds the index of the selected level instance", () => {
    const levels = [mockLevel("Basement"), mockLevel("Ground floor"), mockLevel("Attic")];
    expect(findSelectedLevelIndex(levels, levels[1]!)).toBe(1);
  });

  it("returns -1 when the selected level isn't in the list", () => {
    const levels = [mockLevel("Basement")];
    expect(findSelectedLevelIndex(levels, mockLevel("Attic"))).toBe(-1);
  });
});
