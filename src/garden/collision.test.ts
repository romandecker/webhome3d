import { describe, expect, it } from "vitest";
import { createObstacles, type CollisionInput } from "./collision.ts";
import type { PlanPiece, PlanWall } from "./planModel.ts";

const wall = (start: [number, number], end: [number, number], more: Partial<PlanWall> = {}): PlanWall => ({
  id: "wall", start, end, thickness: 30, height: 250, elevation: 0, ...more,
});

const piece = (more: Partial<PlanPiece>): PlanPiece => ({
  id: "piece", name: "Thing", catalogId: null, width: 100, depth: 100, x: 0, y: 0, angle: 0,
  height: 100, elevation: 0, levelElevation: 0, isDoorOrWindow: false, ...more,
});

function obstacles(more: Partial<CollisionInput>) {
  return createObstacles({ walls: [], pieces: [], looks: new Map(), fences: [], outlines: [], ...more });
}

describe("walls", () => {
  const space = obstacles({ walls: [wall([0, 0], [1000, 0])] });

  it("stop the visitor", () => {
    expect(space.move([500, 100], [500, -100])[1]).toBeGreaterThan(0);
  });

  it("let the visitor slide along", () => {
    const [x, y] = space.move([500, 40], [560, -40]);

    expect(x).toBeCloseTo(560);
    expect(y).toBeGreaterThan(0);
  });

  it("are no obstacle if they only mark a line", () => {
    const marking = obstacles({ walls: [wall([0, 0], [1000, 0], { height: 15 })] });

    expect(marking.move([500, 100], [500, -100])).toEqual([500, -100]);
  });
});

describe("doors", () => {
  const door = (more: Partial<PlanPiece>) =>
    piece({ name: "Door", isDoorOrWindow: true, x: 500, width: 90, depth: 30, height: 210, ...more });
  const through = (doorOrWindow: PlanPiece) =>
    obstacles({ walls: [wall([0, 0], [1000, 0])], pieces: [doorOrWindow] }).move([500, 100], [500, -100]);

  it("let the visitor through", () => {
    expect(through(door({}))).toEqual([500, -100]);
  });

  it("stop the visitor beside the opening", () => {
    const space = obstacles({ walls: [wall([0, 0], [1000, 0])], pieces: [door({})] });

    expect(space.move([600, 100], [600, -100])[1]).toBeGreaterThan(0);
  });

  it.each([
    ["a window with a sill", { elevation: 100 }],
    ["a garage door", { name: "Garage door" }],
    ["a fixed window", { name: "Fixed window" }],
  ])("do not include %s", (_, more) => {
    expect(through(door(more))[1]).toBeGreaterThan(0);
  });
});

describe("objects and fences", () => {
  it("stops at a large object, also when it is rotated", () => {
    const car = piece({ x: 0, y: 0, width: 400, depth: 180, angle: Math.PI / 2 });
    const space = obstacles({ pieces: [car], looks: new Map([["piece", { kind: "model" }]]) });

    expect(space.isFree(0, 190)).toBe(false);
    expect(space.isFree(190, 0)).toBe(true);
  });

  it("walks over small and hidden objects", () => {
    const small = piece({ width: 30, depth: 30 });
    const hidden = piece({ id: "gone" });
    const space = obstacles({
      pieces: [small, hidden],
      looks: new Map([["piece", { kind: "model" }], ["gone", { kind: "hidden" }]]),
    });

    expect(space.isFree(0, 0)).toBe(true);
  });

  it("stops at the trunk of a tree, not at its crown", () => {
    const tree = piece({ width: 400, depth: 400, height: 500 });
    const space = obstacles({
      pieces: [tree],
      looks: new Map([["piece", { kind: "plant", species: "tree", scale: 1 }]]),
    });

    expect(space.isFree(0, 10)).toBe(false);
    expect(space.isFree(0, 100)).toBe(true);
  });

  it("stops at a fence, but not at its gate", () => {
    const space = obstacles({
      fences: [{ type: "chainLink", height: 120, lines: [[[0, 0], [1000, 0]]], gates: [{ from: [400, 0], to: [500, 0] }] }],
    });

    expect(space.move([200, 100], [200, -100])[1]).toBeGreaterThan(0);
    expect(space.move([450, 100], [450, -100])).toEqual([450, -100]);
  });
});

describe("a visitor inside an obstacle", () => {
  const space = obstacles({ pieces: [piece({})], looks: new Map([["piece", { kind: "model" }]]) });

  it("can walk out", () => {
    expect(space.move([0, 0], [0, 200])).toEqual([0, 200]);
  });

  it("is moved to a free place on a jump there", () => {
    const [x, y] = space.nearestFree(0, 0);

    expect(space.isFree(x, y)).toBe(true);
    expect(Math.hypot(x, y)).toBeLessThan(150);
  });
});
