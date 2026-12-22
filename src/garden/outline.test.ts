import { describe, expect, it } from "vitest";
import type { Point } from "./gardenData.ts";
import { boundsOf } from "./geometry.ts";
import { buildingOutlines, type OutlineWall } from "./outline.ts";

const wall = (from: Point, to: Point, thickness = 20): OutlineWall => ({ start: from, end: to, thickness });

const square = (x: number, y: number, size: number): OutlineWall[] => [
  wall([x, y], [x + size, y]),
  wall([x + size, y], [x + size, y + size]),
  wall([x + size, y + size], [x, y + size]),
  wall([x, y + size], [x, y]),
];

describe("buildingOutlines", () => {
  it("gives the outer face of a closed house", () => {
    const [outline, ...rest] = buildingOutlines(square(0, 0, 400));

    expect(rest).toEqual([]);
    expect(outline).toHaveLength(4);
    expect(boundsOf(outline!)).toEqual({ minX: -10, minY: -10, maxX: 410, maxY: 410 });
  });

  it("ignores interior walls and follows a T joint", () => {
    const outlines = buildingOutlines([
      ...square(0, 0, 400),
      wall([200, 0], [200, 400]),
      wall([200, 200], [300, 200]),
    ]);

    expect(outlines).toHaveLength(1);
    expect(boundsOf(outlines[0]!)).toEqual({ minX: -10, minY: -10, maxX: 410, maxY: 410 });
  });

  it("closes a building part that shares a side with another part", () => {
    const [outline] = buildingOutlines([
      wall([0, 0], [0, 300]),
      wall([0, 300], [500, 300]),
      wall([500, 300], [500, 0]),
    ]);

    expect(boundsOf(outline!)).toEqual({ minX: -10, minY: -10, maxX: 510, maxY: 310 });
  });

  it("keeps separate buildings apart", () => {
    expect(buildingOutlines([...square(0, 0, 400), ...square(1000, 0, 300)])).toHaveLength(2);
  });

  it("drops a single wall and a room inside another building", () => {
    expect(buildingOutlines([wall([0, 0], [500, 0])])).toEqual([]);
    expect(buildingOutlines([...square(0, 0, 1000), ...square(200, 200, 300)])).toHaveLength(1);
  });
});
