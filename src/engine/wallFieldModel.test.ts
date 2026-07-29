import { describe, expect, it, vi } from "vitest";
import { WallController, type Wall } from "sweethome3dts/SweetHome3D";
import {
  applyWallFieldEdits,
  buildWallFieldModel,
  type WallFieldEdit,
} from "./wallFieldModel.js";
import type { EngineLengthUnit } from "./dimensions.js";

const { WallShape } = WallController;

function mockController(overrides: Partial<WallController> = {}): WallController {
  return {
    getXStart: () => 0,
    setXStart: vi.fn(),
    getYStart: () => 0,
    setYStart: vi.fn(),
    getXEnd: () => 300,
    setXEnd: vi.fn(),
    getYEnd: () => 0,
    setYEnd: vi.fn(),
    getDistanceToEndPoint: () => 300,
    setDistanceToEndPoint: vi.fn(),
    getThickness: () => 10,
    setThickness: vi.fn(),
    getShape: () => WallShape.RECTANGULAR_WALL,
    setShape: vi.fn(),
    getRectangularWallHeight: () => 250,
    setRectangularWallHeight: vi.fn(),
    getSlopingWallHeightAtStart: () => 250,
    setSlopingWallHeightAtStart: vi.fn(),
    getSlopingWallHeightAtEnd: () => 250,
    setSlopingWallHeightAtEnd: vi.fn(),
    getArcExtentInDegrees: () => 0,
    setArcExtentInDegrees: vi.fn(),
    modifyWalls: vi.fn(),
    ...overrides,
  } as WallController;
}

function mockWall(overrides: Partial<Wall> = {}): Wall {
  return {
    getXStart: () => 0,
    getYStart: () => 0,
    getXEnd: () => 300,
    getYEnd: () => 0,
    getLength: () => 300,
    getThickness: () => 10,
    getHeight: () => 250,
    ...overrides,
  } as Wall;
}

function mockLengthUnit(overrides: Partial<EngineLengthUnit> = {}): EngineLengthUnit {
  return {
    getMinimumLength: () => 0.1,
    getMaximumLength: () => 100_000,
    getMaximumElevation: () => 10_000,
    ...overrides,
  };
}

describe("buildWallFieldModel", () => {
  it("lists start/end coordinates, distance, thickness and height in order for a rectangular wall", () => {
    const model = buildWallFieldModel(mockController(), mockWall(), "metric");

    expect(model.fields.map((f) => f.key)).toEqual([
      "xStart",
      "yStart",
      "xEnd",
      "yEnd",
      "distance",
      "thickness",
      "height",
    ]);
  });

  it("has no name field", () => {
    const model = buildWallFieldModel(mockController(), mockWall(), "metric");

    expect(model.fields.some((f) => (f.key as string) === "name")).toBe(false);
  });

  it("labels length fields with the metric unit and formats values in cm", () => {
    const controller = mockController({ getXStart: () => 415.34 });

    const model = buildWallFieldModel(controller, mockWall(), "metric");
    const xStart = model.fields.find((f) => f.key === "xStart")!;

    expect(xStart.label).toBe("Start X (cm)");
    expect(xStart.value).toBe("415.3");
  });

  it("labels length fields with the imperial unit and converts values to inches", () => {
    const controller = mockController({ getXStart: () => 254 });

    const model = buildWallFieldModel(controller, mockWall(), "imperial");
    const xStart = model.fields.find((f) => f.key === "xStart")!;

    expect(xStart.label).toBe("Start X (in)");
    expect(xStart.value).toBe("100");
  });

  it("shows the distance between end points from the controller", () => {
    const controller = mockController({ getDistanceToEndPoint: () => 415.3 });

    const model = buildWallFieldModel(controller, mockWall(), "metric");

    expect(model.fields.find((f) => f.key === "distance")!.value).toBe("415.3");
  });

  it("shows a single height field for a rectangular wall", () => {
    const controller = mockController({
      getShape: () => WallShape.RECTANGULAR_WALL,
      getRectangularWallHeight: () => 240,
    });

    const model = buildWallFieldModel(controller, mockWall({ getHeight: () => 240 }), "metric");

    expect(model.fields.map((f) => f.key)).toContain("height");
    expect(model.fields.some((f) => f.key === "heightAtStart")).toBe(false);
    expect(model.fields.some((f) => f.key === "heightAtEnd")).toBe(false);
    expect(model.fields.find((f) => f.key === "height")!.value).toBe("240");
  });

  it("shows height-at-start and height-at-end separately for a sloping wall", () => {
    const controller = mockController({
      getShape: () => WallShape.SLOPING_WALL,
      getSlopingWallHeightAtStart: () => 240,
      getSlopingWallHeightAtEnd: () => 300,
    });

    const model = buildWallFieldModel(controller, mockWall(), "metric");

    expect(model.fields.some((f) => f.key === "height")).toBe(false);
    expect(model.fields.find((f) => f.key === "heightAtStart")!.value).toBe("240");
    expect(model.fields.find((f) => f.key === "heightAtEnd")!.value).toBe("300");
  });

  it("shows an explicit rectangular height as a normal value, not inherited", () => {
    const controller = mockController({ getRectangularWallHeight: () => 240 });

    const model = buildWallFieldModel(controller, mockWall({ getHeight: () => 240 }), "metric");
    const height = model.fields.find((f) => f.key === "height")!;

    expect(height.inherited).toBeFalsy();
    expect(height.value).toBe("240");
  });

  it("shows a null wall height as inherited, with an empty value rather than the resolved default", () => {
    const controller = mockController({ getRectangularWallHeight: () => 240 });

    const model = buildWallFieldModel(controller, mockWall({ getHeight: () => null }), "metric");
    const height = model.fields.find((f) => f.key === "height")!;

    expect(height.inherited).toBe(true);
    expect(height.value).toBe("");
  });

  it("hides arc extent when it is zero", () => {
    const controller = mockController({ getArcExtentInDegrees: () => 0 });

    const model = buildWallFieldModel(controller, mockWall(), "metric");

    expect(model.arcExtentDegrees).toBeNull();
  });

  it("shows arc extent when it is non-zero", () => {
    const controller = mockController({ getArcExtentInDegrees: () => 90 });

    const model = buildWallFieldModel(controller, mockWall(), "metric");

    expect(model.arcExtentDegrees).toBe(90);
  });
});

describe("applyWallFieldEdits", () => {
  it("writes back only the fields that were actually edited", () => {
    const controller = mockController();
    const edits: WallFieldEdit[] = [{ key: "thickness", rawText: "12" }];

    const result = applyWallFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(result.ok).toBe(true);
    expect(controller.setThickness).toHaveBeenCalledWith(12);
    expect(controller.setXStart).not.toHaveBeenCalled();
    expect(controller.setYStart).not.toHaveBeenCalled();
    expect(controller.setXEnd).not.toHaveBeenCalled();
    expect(controller.setYEnd).not.toHaveBeenCalled();
    expect(controller.setDistanceToEndPoint).not.toHaveBeenCalled();
    expect(controller.setRectangularWallHeight).not.toHaveBeenCalled();
  });

  it("calls no setters at all when there are no edits", () => {
    const controller = mockController();

    const result = applyWallFieldEdits(controller, [], "metric", mockLengthUnit());

    expect(result.ok).toBe(true);
    expect(controller.setXStart).not.toHaveBeenCalled();
  });

  it("resets the controller's height back to null when an inherited height is left untouched (otherwise modifyWalls() would bake in the resolved default — the controller always resolves it non-null for a single wall)", () => {
    const controller = mockController();
    const edits: WallFieldEdit[] = [{ key: "thickness", rawText: "12" }];

    const result = applyWallFieldEdits(controller, edits, "metric", mockLengthUnit(), true);

    expect(result.ok).toBe(true);
    expect(controller.setRectangularWallHeight).toHaveBeenCalledWith(null);
  });

  it("does not reset height to null when it wasn't inherited to begin with", () => {
    const controller = mockController();
    const edits: WallFieldEdit[] = [{ key: "thickness", rawText: "12" }];

    applyWallFieldEdits(controller, edits, "metric", mockLengthUnit(), false);

    expect(controller.setRectangularWallHeight).not.toHaveBeenCalled();
  });

  it("does not reset height to null when the user explicitly edits it, even if it started out inherited", () => {
    const controller = mockController();
    const edits: WallFieldEdit[] = [{ key: "height", rawText: "260" }];

    applyWallFieldEdits(controller, edits, "metric", mockLengthUnit(), true);

    expect(controller.setRectangularWallHeight).toHaveBeenCalledTimes(1);
    expect(controller.setRectangularWallHeight).toHaveBeenCalledWith(260);
  });

  it("keeps an inherited height inherited on Apply with zero edits at all (the bug this seam exists to catch)", () => {
    const controller = mockController();

    const result = applyWallFieldEdits(controller, [], "metric", mockLengthUnit(), true);

    expect(result.ok).toBe(true);
    expect(controller.setRectangularWallHeight).toHaveBeenCalledWith(null);
  });

  it("delegates an edited end point to the controller's own setter (coupled-field arithmetic stays the controller's job)", () => {
    const controller = mockController();
    const edits: WallFieldEdit[] = [{ key: "xEnd", rawText: "400" }];

    applyWallFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(controller.setXEnd).toHaveBeenCalledWith(400);
    expect(controller.setDistanceToEndPoint).not.toHaveBeenCalled();
  });

  it("delegates an edited distance to the controller's own setDistanceToEndPoint", () => {
    const controller = mockController();
    const edits: WallFieldEdit[] = [{ key: "distance", rawText: "500" }];

    applyWallFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(controller.setDistanceToEndPoint).toHaveBeenCalledWith(500);
    expect(controller.setXEnd).not.toHaveBeenCalled();
    expect(controller.setYEnd).not.toHaveBeenCalled();
  });

  it("writes a rectangular height edit through setRectangularWallHeight", () => {
    const controller = mockController();
    const edits: WallFieldEdit[] = [{ key: "height", rawText: "260" }];

    applyWallFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(controller.setRectangularWallHeight).toHaveBeenCalledWith(260);
  });

  it("writes sloping height edits through their own setters", () => {
    const controller = mockController();
    const edits: WallFieldEdit[] = [
      { key: "heightAtStart", rawText: "240" },
      { key: "heightAtEnd", rawText: "300" },
    ];

    applyWallFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(controller.setSlopingWallHeightAtStart).toHaveBeenCalledWith(240);
    expect(controller.setSlopingWallHeightAtEnd).toHaveBeenCalledWith(300);
  });

  it("converts an edited imperial length back to centimetres before writing it back", () => {
    const controller = mockController();
    const edits: WallFieldEdit[] = [{ key: "thickness", rawText: "100" }];

    applyWallFieldEdits(controller, edits, "imperial", mockLengthUnit());

    expect(controller.setThickness).toHaveBeenCalledWith(254);
  });

  it("accepts a negative start/end coordinate (position can be negative, unlike thickness or height)", () => {
    const controller = mockController();
    const edits: WallFieldEdit[] = [
      { key: "xStart", rawText: "-150" },
      { key: "yStart", rawText: "-75" },
    ];

    const result = applyWallFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(result.ok).toBe(true);
    expect(controller.setXStart).toHaveBeenCalledWith(-150);
    expect(controller.setYStart).toHaveBeenCalledWith(-75);
  });

  it("rejects a distance at or below zero (unlike a coordinate, which has no floor)", () => {
    const controller = mockController();
    const lengthUnit = mockLengthUnit({ getMinimumLength: () => 0.1 });
    const edits: WallFieldEdit[] = [{ key: "distance", rawText: "0" }];

    const result = applyWallFieldEdits(controller, edits, "metric", lengthUnit);

    expect(result).toEqual({ ok: false, invalidKeys: ["distance"] });
    expect(controller.setDistanceToEndPoint).not.toHaveBeenCalled();
  });

  it("rejects unparseable text for a length field", () => {
    const controller = mockController();
    const edits: WallFieldEdit[] = [{ key: "thickness", rawText: "not a number" }];

    const result = applyWallFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(result).toEqual({ ok: false, invalidKeys: ["thickness"] });
    expect(controller.setThickness).not.toHaveBeenCalled();
  });

  it("rejects a length outside the active unit's own minimum/maximum", () => {
    const controller = mockController();
    const lengthUnit = mockLengthUnit({ getMaximumLength: () => 1000 });
    const edits: WallFieldEdit[] = [{ key: "thickness", rawText: "1000.1" }];

    const result = applyWallFieldEdits(controller, edits, "metric", lengthUnit);

    expect(result).toEqual({ ok: false, invalidKeys: ["thickness"] });
    expect(controller.setThickness).not.toHaveBeenCalled();
  });

  it("applies nothing at all when one of several edits is invalid", () => {
    const controller = mockController();
    const edits: WallFieldEdit[] = [
      { key: "thickness", rawText: "12" },
      { key: "height", rawText: "not a number" },
    ];

    const result = applyWallFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(result.ok).toBe(false);
    expect(controller.setThickness).not.toHaveBeenCalled();
    expect(controller.setRectangularWallHeight).not.toHaveBeenCalled();
  });

  it("collects every invalid key rather than stopping at the first", () => {
    const controller = mockController();
    const edits: WallFieldEdit[] = [
      { key: "thickness", rawText: "not a number" },
      { key: "height", rawText: "-1" },
    ];

    const result = applyWallFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(result).toEqual({ ok: false, invalidKeys: ["thickness", "height"] });
  });
});
