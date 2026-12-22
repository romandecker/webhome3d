import { describe, expect, it } from "vitest";
import { hitThing, placeLabels, type Thing } from "./things.ts";

const box = (more: Partial<NonNullable<Thing["box"]>> = {}) => ({
  x: 0, y: -500, angle: 0, width: 100, depth: 100, bottom: 0, top: 100, ...more,
});
const thing = (name: string, more: Partial<Thing> = {}): Thing => ({
  name, info: "", at: [0, -500], height: 100, label: true, ...more,
});

// An eye at 166 cm that looks north and a little down.
const ray = { origin: [0, 166, 0] as const, direction: [0, -0.2, -1] as const };
const flat = { groundAt: () => 0, blocks: () => false };

describe("hitThing", () => {
  it("finds the nearest object on the ray", () => {
    const near = thing("near", { box: box({ y: -400 }) });
    const far = thing("far", { box: box({ y: -700 }) });

    expect(hitThing([far, near], ray, flat).thing).toBe(near);
  });

  it("finds a bed below the tapped ground, and the place on the ground", () => {
    const bed = thing("bed", { outline: [[-100, -900], [100, -900], [100, -700], [-100, -700]] });

    const hit = hitThing([bed], ray, flat);

    expect(hit.thing).toBe(bed);
    expect(hit.ground![1]).toBeCloseTo(-825, -2);
  });

  it("finds nothing behind a wall", () => {
    const hidden = thing("hidden", { box: box({ y: -700 }) });

    const hit = hitThing([hidden], ray, { ...flat, blocks: (_, y) => y < -300 });

    expect(hit).toEqual({ thing: null, ground: null });
  });

  it("turns the box with the object", () => {
    const long = (angle: number) => thing("long", { box: box({ x: 200, width: 500, depth: 20, angle }) });

    expect(hitThing([long(Math.PI / 2)], ray, flat).thing).toBeNull();
    expect(hitThing([long(0)], ray, flat).thing).not.toBeNull();
  });
});

describe("placeLabels", () => {
  const at = (name: string, x: number, y: number, distance: number) => ({ name, x, y, distance });

  it("shows near names first, each once, without overlap", () => {
    const shown = placeLabels(
      [at("far", 100, 100, 900), at("near", 110, 105, 100), at("near", 400, 100, 200), at("other", 400, 300, 300)],
      2600,
    );

    expect(shown.map((label) => label.name)).toEqual(["near", "other"]);
  });

  it("leaves out names that are too far", () => {
    expect(placeLabels([at("away", 10, 10, 3000)], 2600)).toEqual([]);
  });
});
