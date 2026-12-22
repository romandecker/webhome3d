import { describe, expect, it } from "vitest";
import type { GardenData, Point } from "./gardenData.ts";
import type { PlanModel, PlanPiece, PlanRoom, PlanWall } from "./planModel.ts";
import { createSite, stageSite } from "./site.ts";

const rectangle = (x: number, y: number, width: number, depth: number): Point[] => [
  [x, y], [x + width, y], [x + width, y + depth], [x, y + depth],
];

const walls: PlanWall[] = rectangle(0, 0, 600, 400).map((start, i, points) => ({
  id: `wall-${i}`,
  start,
  end: points[(i + 1) % 4]!,
  thickness: 30,
  height: i === 0 ? 282 : 276,
  elevation: 0,
}));

const room = (id: string, points: Point[], values: Partial<PlanRoom> = {}): PlanRoom => ({
  id,
  points,
  name: "",
  textureName: null,
  floorColor: null,
  floorVisible: true,
  elevation: 0,
  ...values,
});

/** A lawn that goes around the house, as one outline with a slit. */
const lawn = room(
  "lawn",
  [[-1000, -1000], [1600, -1000], [1600, 1400], [-1000, 1400], [-1000, 200], [-20, 200],
    [-20, 420], [620, 420], [620, -20], [-20, -20], [-20, 190], [-1000, 190]],
  { textureName: "Grass" },
);

const plan: PlanModel = {
  rooms: [room("inside", rectangle(20, 20, 560, 360)), lawn],
  walls,
  pieces: [],
  northDirection: 0,
};

describe("createSite", () => {
  it("tells a lawn around the house from a room in the house", () => {
    const { grounds } = stageSite(createSite(plan, null), "");

    expect(grounds.get("inside")).toEqual({ kind: "indoor" });
    expect(grounds.get("lawn")).toEqual({ kind: "paint", paint: "lawn" });
  });

  it("puts a flat roof on each building of a plan without garden data", () => {
    const { roofs, boundary } = createSite(plan, null);

    expect(roofs).toHaveLength(1);
    expect(roofs[0]).toMatchObject({ wallTop: 276, top: 312, color: null });
    expect(boundary).toHaveLength(4);
  });

  it("takes roof height and facade colour from the walls that the data names", () => {
    const ids = walls.map((wall) => wall.id);
    const data: GardenData = {
      version: 1,
      house: { roofs: [{ walls: ids, height: 385 }], facades: [{ walls: ids, color: "#ffeedd" }] },
    };

    expect(createSite(plan, data).roofs[0]).toMatchObject({ top: 385, color: "#ffeedd" });
  });

  const piece = (values: Partial<PlanPiece>): PlanPiece => ({
    id: "piece",
    name: "",
    catalogId: null,
    isDoorOrWindow: false,
    x: 300,
    y: 200,
    angle: 0,
    width: 700,
    depth: 500,
    height: 250,
    elevation: 270,
    levelElevation: 0,
    ...values,
  });
  const roofCount = (pieces: PlanPiece[]) => createSite({ ...plan, pieces }, null).roofs.length;

  it("adds no flat roof where the plan has its own roof as furniture", () => {
    expect(roofCount([piece({})])).toBe(0);
    // Two slopes, one of them turned around.
    const slopes = [piece({ y: 100, depth: 260 }), piece({ y: 300, depth: 260, angle: Math.PI })];
    expect(roofCount(slopes)).toBe(0);
    // A turn by a quarter swaps width and depth.
    expect(roofCount([piece({ width: 500, depth: 700, angle: Math.PI / 2 })])).toBe(0);
  });

  it("keeps the flat roof below furniture that is small or low", () => {
    expect(roofCount([piece({ width: 150, depth: 150 })])).toBe(1);
    expect(roofCount([piece({ elevation: 0, height: 100 })])).toBe(1);
  });

  it("adds no roof on a lower level of a building with its own roof", () => {
    const upper = walls.map((wall) => ({ ...wall, id: `upper-${wall.id}`, elevation: 290 }));
    const roof = piece({ levelElevation: 290 });

    expect(createSite({ ...plan, walls: [...walls, ...upper], pieces: [roof] }, null).roofs).toEqual([]);
  });
});
