import { describe, expect, it, vi } from "vitest";
import type { HomeFurnitureController } from "sweethome3dts/SweetHome3D";
import {
  applyFurnitureFieldEdits,
  buildFurnitureFieldModel,
  type FurnitureFieldEdit,
} from "./furnitureFieldModel.js";
import type { EngineLengthUnit } from "./dimensions.js";

function mockController(
  overrides: Partial<HomeFurnitureController> = {},
): HomeFurnitureController {
  return {
    getName: () => "Sofa",
    setName: vi.fn(),
    getX: () => 100,
    setX: vi.fn(),
    getY: () => 200,
    setY: vi.fn(),
    getElevation: () => 0,
    setElevation: vi.fn(),
    getAngleInDegrees: () => 0,
    setAngleInDegrees: vi.fn(),
    getWidth: () => 200,
    setWidth: vi.fn(),
    getDepth: () => 90,
    setDepth: vi.fn(),
    getHeight: () => 85,
    setHeight: vi.fn(),
    isProportional: () => false,
    setProportional: vi.fn(),
    isResizable: () => true,
    isPropertyEditable: () => true,
    modifyFurniture: vi.fn(),
    ...overrides,
  } as HomeFurnitureController;
}

function mockLengthUnit(overrides: Partial<EngineLengthUnit> = {}): EngineLengthUnit {
  return {
    getMinimumLength: () => 0.1,
    getMaximumLength: () => 100_000,
    getMaximumElevation: () => 10_000,
    ...overrides,
  };
}

describe("buildFurnitureFieldModel", () => {
  it("lists name, x, y, elevation, angle, width, depth, height in order for metric", () => {
    const controller = mockController();

    const model = buildFurnitureFieldModel(controller, "metric");

    expect(model.fields.map((f) => f.key)).toEqual([
      "name",
      "x",
      "y",
      "elevation",
      "angle",
      "width",
      "depth",
      "height",
    ]);
  });

  it("labels length fields with the metric unit and formats values in cm", () => {
    const controller = mockController({ getX: () => 415.34 });

    const model = buildFurnitureFieldModel(controller, "metric");
    const x = model.fields.find((f) => f.key === "x")!;

    expect(x.label).toBe("X (cm)");
    expect(x.value).toBe("415.3");
  });

  it("labels length fields with the imperial unit and converts values to inches", () => {
    const controller = mockController({ getX: () => 254 });

    const model = buildFurnitureFieldModel(controller, "imperial");
    const x = model.fields.find((f) => f.key === "x")!;

    expect(x.label).toBe("X (in)");
    expect(x.value).toBe("100");
  });

  it("shows the piece's name as the name field's value", () => {
    const controller = mockController({ getName: () => "Dining Table" });

    const model = buildFurnitureFieldModel(controller, "metric");

    expect(model.fields.find((f) => f.key === "name")!.value).toBe("Dining Table");
  });

  it("marks every non-size field editable regardless of resizability", () => {
    const controller = mockController({ isResizable: () => false });

    const model = buildFurnitureFieldModel(controller, "metric");

    for (const key of ["name", "x", "y", "elevation", "angle"] as const) {
      expect(model.fields.find((f) => f.key === key)!.editable).toBe(true);
    }
  });

  it("marks size fields non-editable when the piece cannot be resized", () => {
    const controller = mockController({ isResizable: () => false });

    const model = buildFurnitureFieldModel(controller, "metric");

    for (const key of ["width", "depth", "height"] as const) {
      expect(model.fields.find((f) => f.key === key)!.editable).toBe(false);
    }
  });

  it("marks size fields editable when the piece can be resized", () => {
    const controller = mockController({ isResizable: () => true });

    const model = buildFurnitureFieldModel(controller, "metric");

    for (const key of ["width", "depth", "height"] as const) {
      expect(model.fields.find((f) => f.key === key)!.editable).toBe(true);
    }
  });

  it("hides a field entirely when the controller reports it as not editable", () => {
    const controller = mockController({
      isPropertyEditable: (property) => property !== "WIDTH",
    });

    const model = buildFurnitureFieldModel(controller, "metric");

    expect(model.fields.some((f) => f.key === "width")).toBe(false);
    expect(model.fields.some((f) => f.key === "depth")).toBe(true);
  });

  it("shows the keep-proportions toggle when PROPORTIONAL is editable", () => {
    const controller = mockController({ isPropertyEditable: () => true });

    const model = buildFurnitureFieldModel(controller, "metric");

    expect(model.showKeepProportionsToggle).toBe(true);
  });

  it("hides the keep-proportions toggle when PROPORTIONAL isn't editable", () => {
    const controller = mockController({
      isPropertyEditable: (property) => property !== "PROPORTIONAL",
    });

    const model = buildFurnitureFieldModel(controller, "metric");

    expect(model.showKeepProportionsToggle).toBe(false);
  });

  it("reflects the controller's current keep-proportions state", () => {
    const controller = mockController({ isProportional: () => true });

    const model = buildFurnitureFieldModel(controller, "metric");

    expect(model.keepProportions).toBe(true);
  });
});

describe("applyFurnitureFieldEdits", () => {
  it("writes back only the fields that were actually edited", () => {
    const controller = mockController();
    const edits: FurnitureFieldEdit[] = [{ key: "width", rawText: "220" }];

    const result = applyFurnitureFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(result.ok).toBe(true);
    expect(controller.setWidth).toHaveBeenCalledWith(220);
    expect(controller.setX).not.toHaveBeenCalled();
    expect(controller.setY).not.toHaveBeenCalled();
    expect(controller.setElevation).not.toHaveBeenCalled();
    expect(controller.setAngleInDegrees).not.toHaveBeenCalled();
    expect(controller.setDepth).not.toHaveBeenCalled();
    expect(controller.setHeight).not.toHaveBeenCalled();
    expect(controller.setName).not.toHaveBeenCalled();
  });

  it("calls no setters at all when there are no edits", () => {
    const controller = mockController();

    const result = applyFurnitureFieldEdits(controller, [], "metric", mockLengthUnit());

    expect(result.ok).toBe(true);
    expect(controller.setProportional).not.toHaveBeenCalled();
    expect(controller.setWidth).not.toHaveBeenCalled();
  });

  it("converts an edited imperial length back to centimetres before writing it back", () => {
    const controller = mockController();
    const edits: FurnitureFieldEdit[] = [{ key: "width", rawText: "100" }];

    applyFurnitureFieldEdits(controller, edits, "imperial", mockLengthUnit());

    expect(controller.setWidth).toHaveBeenCalledWith(254);
  });

  it("trims the name and stores null for a blank name", () => {
    const controller = mockController();
    const edits: FurnitureFieldEdit[] = [{ key: "name", rawText: "  " }];

    applyFurnitureFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(controller.setName).toHaveBeenCalledWith(null);
  });

  it("writes a non-blank trimmed name", () => {
    const controller = mockController();
    const edits: FurnitureFieldEdit[] = [{ key: "name", rawText: "  Armchair  " }];

    applyFurnitureFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(controller.setName).toHaveBeenCalledWith("Armchair");
  });

  it("writes a valid angle in degrees", () => {
    const controller = mockController();
    const edits: FurnitureFieldEdit[] = [{ key: "angle", rawText: "45" }];

    applyFurnitureFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(controller.setAngleInDegrees).toHaveBeenCalledWith(45);
  });

  it("rejects an angle outside 0-360 and applies nothing", () => {
    const controller = mockController();
    const edits: FurnitureFieldEdit[] = [{ key: "angle", rawText: "361" }];

    const result = applyFurnitureFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(result).toEqual({ ok: false, invalidKeys: ["angle"] });
    expect(controller.setAngleInDegrees).not.toHaveBeenCalled();
  });

  it("rejects unparseable text for a length field", () => {
    const controller = mockController();
    const edits: FurnitureFieldEdit[] = [{ key: "width", rawText: "not a number" }];

    const result = applyFurnitureFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(result).toEqual({ ok: false, invalidKeys: ["width"] });
    expect(controller.setWidth).not.toHaveBeenCalled();
  });

  it("rejects a length outside the active unit's own minimum/maximum", () => {
    const controller = mockController();
    const lengthUnit = mockLengthUnit({ getMaximumLength: () => 1000 });
    const edits: FurnitureFieldEdit[] = [{ key: "width", rawText: "1000.1" }];

    const result = applyFurnitureFieldEdits(controller, edits, "metric", lengthUnit);

    expect(result).toEqual({ ok: false, invalidKeys: ["width"] });
    expect(controller.setWidth).not.toHaveBeenCalled();
  });

  it("accepts a negative X/Y (furniture position can be negative, unlike its size)", () => {
    const controller = mockController();
    const edits: FurnitureFieldEdit[] = [
      { key: "x", rawText: "-150" },
      { key: "y", rawText: "-75" },
    ];

    const result = applyFurnitureFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(result.ok).toBe(true);
    expect(controller.setX).toHaveBeenCalledWith(-150);
    expect(controller.setY).toHaveBeenCalledWith(-75);
  });

  it("rejects elevation above the unit's own maximum elevation, not its maximum length", () => {
    const controller = mockController();
    const lengthUnit = mockLengthUnit({ getMaximumLength: () => 100_000, getMaximumElevation: () => 1000 });
    const edits: FurnitureFieldEdit[] = [{ key: "elevation", rawText: "1000.1" }];

    const result = applyFurnitureFieldEdits(controller, edits, "metric", lengthUnit);

    expect(result).toEqual({ ok: false, invalidKeys: ["elevation"] });
    expect(controller.setElevation).not.toHaveBeenCalled();
  });

  it("rejects a negative elevation", () => {
    const controller = mockController();
    const edits: FurnitureFieldEdit[] = [{ key: "elevation", rawText: "-1" }];

    const result = applyFurnitureFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(result).toEqual({ ok: false, invalidKeys: ["elevation"] });
    expect(controller.setElevation).not.toHaveBeenCalled();
  });

  it("rejects a width below the unit's own minimum length (unlike X/Y, which has no floor)", () => {
    const controller = mockController();
    const lengthUnit = mockLengthUnit({ getMinimumLength: () => 10 });
    const edits: FurnitureFieldEdit[] = [{ key: "width", rawText: "5" }];

    const result = applyFurnitureFieldEdits(controller, edits, "metric", lengthUnit);

    expect(result).toEqual({ ok: false, invalidKeys: ["width"] });
    expect(controller.setWidth).not.toHaveBeenCalled();
  });

  it("applies nothing at all when one of several edits is invalid", () => {
    const controller = mockController();
    const edits: FurnitureFieldEdit[] = [
      { key: "width", rawText: "220" },
      { key: "depth", rawText: "not a number" },
    ];

    const result = applyFurnitureFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(result.ok).toBe(false);
    expect(controller.setWidth).not.toHaveBeenCalled();
    expect(controller.setDepth).not.toHaveBeenCalled();
  });

  it("collects every invalid key rather than stopping at the first", () => {
    const controller = mockController();
    const edits: FurnitureFieldEdit[] = [
      { key: "width", rawText: "not a number" },
      { key: "angle", rawText: "-1" },
    ];

    const result = applyFurnitureFieldEdits(controller, edits, "metric", mockLengthUnit());

    expect(result).toEqual({ ok: false, invalidKeys: ["width", "angle"] });
  });

  it("only sets keep-proportions when explicitly provided", () => {
    const controller = mockController();

    applyFurnitureFieldEdits(controller, [], "metric", mockLengthUnit(), true);
    expect(controller.setProportional).toHaveBeenCalledWith(true);

    vi.mocked(controller.setProportional).mockClear();
    applyFurnitureFieldEdits(controller, [], "metric", mockLengthUnit());
    expect(controller.setProportional).not.toHaveBeenCalled();
  });
});
