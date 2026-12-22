import { describe, expect, it } from "vitest";
import { seededRandom } from "./geometry.ts";
import { stepMower } from "./mower.ts";

describe("robot mower", () => {
  it("drives over the lawn and turns at its edge", () => {
    const lawn = (x: number, y: number) => Math.abs(x) < 200 && Math.abs(y) < 200;
    const random = seededRandom(1);
    let mower = { x: 0, y: 0, heading: 0 };
    const places: number[] = [];
    for (let i = 0; i < 2000; i++) {
      mower = stepMower(mower, 0.1, lawn, random);
      expect(lawn(mower.x, mower.y)).toBe(true);
      places.push(mower.x);
    }

    expect(Math.max(...places) - Math.min(...places)).toBeGreaterThan(100);
  });
});
