import { describe, expect, it } from "vitest";
import type { Point } from "./gardenData.ts";
import { createTerrain, type TerrainInput } from "./terrain.ts";

const boundary: Point[] = [[0, 0], [4000, 0], [4000, 4000], [0, 4000]];
const house: Point[] = [[1500, 1500], [2500, 1500], [2500, 2500], [1500, 2500]];

const input: TerrainInput = {
  boundary,
  buildings: [house],
  terrain: {
    zeroAltitude: 100,
    houseAltitude: 99.8,
    edgeAltitudes: [[0, 0, 99], [4000, 0, 99], [4000, 4000, 99.4], [0, 4000, 99.4]],
  },
};

describe("createTerrain", () => {
  it("is at the edge altitudes on the boundary and interpolates between them", () => {
    const height = createTerrain(input);

    expect(height(0, 0)).toBeCloseTo(-100);
    expect(height(4000, 4000)).toBeCloseTo(-60);
    expect(height(2000, 0)).toBeCloseTo(-100);
    expect(height(4000, 2000)).toBeCloseTo(-80);
  });

  it("is at the house altitude in and at the building", () => {
    const height = createTerrain(input);

    expect(height(2000, 2000)).toBeCloseTo(-20);
    expect(height(1500, 1499)).toBeCloseTo(-20, 0);
    expect(height(2000, 750)).toBeGreaterThan(-100);
    expect(height(2000, 750)).toBeLessThan(-20);
  });

  it("never reaches the floor inside the building", () => {
    const height = createTerrain({ ...input, terrain: { zeroAltitude: 100, houseAltitude: 100.3 } });

    expect(height(2000, 2000)).toBeCloseTo(-5);
  });

  it("is flat and just below the floor without garden data", () => {
    const height = createTerrain({ boundary, buildings: [house] });

    expect([height(0, 0), height(2000, 2000), height(9000, -500)]).toEqual([-5, -5, -5]);
  });

  it("sinks along a hollow, deepest on its line", () => {
    const flat = createTerrain(input);
    const height = createTerrain({
      ...input,
      hollows: [{ line: [[500, 500], [1000, 500]], width: 200, depth: 20 }],
    });

    expect(height(700, 500)).toBeCloseTo(flat(700, 500) - 20);
    expect(height(700, 550)).toBeCloseTo(flat(700, 550) - 10);
    expect(height(700, 620)).toBeCloseTo(flat(700, 620));
  });

  it("is level below a flat object", () => {
    const height = createTerrain({ ...input, level: [{ x: 500, y: 2000, radius: 150 }] });

    expect(height(380, 2000)).toBeCloseTo(height(620, 2000));
  });

  it("stays below a slab", () => {
    const slab: Point[] = [[1000, 1500], [1500, 1500], [1500, 2500], [1000, 2500]];
    const height = createTerrain({ ...input, slabs: [{ outline: slab, top: -10 }] });

    expect(height(1250, 2000)).toBeLessThanOrEqual(-18);
  });

  it("approaches the mean edge altitude far outside the plot", () => {
    expect(createTerrain(input)(2000, 20_000)).toBeCloseTo(-80);
  });
});
