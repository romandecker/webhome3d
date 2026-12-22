import { describe, expect, it } from "vitest";
import type { Point } from "./gardenData.ts";
import { isInside } from "./geometry.ts";
import { layoutBed, type Bed } from "./bedLayout.ts";
import { plantsOf } from "./plants.ts";

const outline: Point[] = [[0, 0], [400, 0], [400, 150], [0, 150]];
const bed: Bed = { outline, planting: { Lavendel: 3, Fetthenne: 1 }, underplanting: {}, density: 1, seed: "bed" };
const plants = plantsOf(null);

describe("layoutBed", () => {
  it("fills the outline with plants of the mix", () => {
    const spots = layoutBed(bed, plants);

    expect(spots.length).toBeGreaterThan(8);
    for (const spot of spots) {
      expect(["Lavendel", "Fetthenne"]).toContain(spot.plant);
      expect(isInside(outline, spot.x, spot.y)).toBe(true);
    }
  });

  it("gives the same planting for the same bed", () => {
    expect(layoutBed(bed, plants)).toEqual(layoutBed(bed, plants));
  });

  it("changes the planting with the outline", () => {
    const wider = layoutBed({ ...bed, outline: [[0, 0], [800, 0], [800, 150], [0, 150]] }, plants);

    expect(wider.length).toBeGreaterThan(layoutBed(bed, plants).length);
    expect(wider.some((spot) => spot.x > 400)).toBe(true);
  });

  it("plants more with a higher density", () => {
    expect(layoutBed({ ...bed, density: 2 }, plants).length).toBeGreaterThan(layoutBed(bed, plants).length);
  });

  it("puts the underplanting between the shrubs", () => {
    const spots = layoutBed(
      {
        ...bed,
        outline: [[0, 0], [900, 0], [900, 300], [0, 300]],
        planting: { Flieder: 1 },
        underplanting: { Storchschnabel: 1 },
      },
      plants,
    );

    expect(spots.some((spot) => spot.plant === "Flieder")).toBe(true);
    expect(spots.some((spot) => spot.plant === "Storchschnabel")).toBe(true);
  });

  it("ignores unknown plants", () => {
    expect(layoutBed({ ...bed, planting: { Unobtainium: 1 } }, plants)).toEqual([]);
  });
});
