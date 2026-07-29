import { describe, expect, it, vi } from "vitest";
import type { Room, RoomController } from "sweethome3dts/SweetHome3D";
import { applyRoomFieldEdits, buildRoomFieldModel, type RoomFieldEdit } from "./roomFieldModel.js";

function mockController(overrides: Partial<RoomController> = {}): RoomController {
  return {
    getName: () => "Living Room",
    setName: vi.fn(),
    modifyRooms: vi.fn(),
    ...overrides,
  } as RoomController;
}

function mockRoom(overrides: Partial<Room> = {}): Room {
  return {
    getName: () => "Living Room",
    getArea: () => 200_000,
    getPoints: () => [
      [0, 0],
      [300, 0],
      [300, 200],
      [0, 200],
    ],
    getPointCount: () => 4,
    getBoundsMinimumCoordinates: () => [0, 0],
    getBoundsMaximumCoordinates: () => [300, 200],
    ...overrides,
  } as Room;
}

describe("buildRoomFieldModel", () => {
  it("lists name, area, perimeter, bounding box and point count in order", () => {
    const model = buildRoomFieldModel(mockController(), mockRoom(), "metric");

    expect(model.fields.map((f) => f.key)).toEqual([
      "name",
      "area",
      "perimeter",
      "boundingWidth",
      "boundingDepth",
      "pointCount",
    ]);
  });

  it("only the name field is editable", () => {
    const model = buildRoomFieldModel(mockController(), mockRoom(), "metric");

    expect(model.fields.find((f) => f.key === "name")!.editable).toBe(true);
    for (const key of ["area", "perimeter", "boundingWidth", "boundingDepth", "pointCount"] as const) {
      expect(model.fields.find((f) => f.key === key)!.editable).toBe(false);
    }
  });

  it("reads the name from the controller, not the raw room", () => {
    const controller = mockController({ getName: () => "From controller" });
    const room = mockRoom({ getName: () => "From room" });

    const model = buildRoomFieldModel(controller, room, "metric");

    expect(model.fields.find((f) => f.key === "name")!.value).toBe("From controller");
  });

  it("shows an empty name field for an unnamed room, not null", () => {
    const controller = mockController({ getName: () => null });

    const model = buildRoomFieldModel(controller, mockRoom(), "metric");

    expect(model.fields.find((f) => f.key === "name")!.value).toBe("");
  });

  it("formats area with the engine's own area formatter", () => {
    const room = mockRoom({ getArea: () => 245_678 });

    const model = buildRoomFieldModel(mockController(), room, "metric");

    expect(model.fields.find((f) => f.key === "area")!.value).toBe("24.6 m²");
  });

  it("formats area in the imperial unit system", () => {
    const room = mockRoom({ getArea: () => 200_000 });

    const model = buildRoomFieldModel(mockController(), room, "imperial");

    expect(model.fields.find((f) => f.key === "area")!.value).toBe("215.3 sq ft");
  });

  it("derives perimeter from the room's point list", () => {
    const room = mockRoom({
      getPoints: () => [
        [0, 0],
        [300, 0],
        [300, 200],
        [0, 200],
      ],
    });

    const model = buildRoomFieldModel(mockController(), room, "metric");

    expect(model.fields.find((f) => f.key === "perimeter")!.value).toBe("1000 cm");
    expect(model.fields.find((f) => f.key === "perimeter")!.label).toBe("Perimeter (cm)");
  });

  it("derives an L-shaped room's perimeter from every edge, not just its bounding box", () => {
    const room = mockRoom({
      getPoints: () => [
        [0, 0],
        [400, 0],
        [400, 200],
        [200, 200],
        [200, 400],
        [0, 400],
      ],
      getPointCount: () => 6,
      getBoundsMinimumCoordinates: () => [0, 0],
      getBoundsMaximumCoordinates: () => [400, 400],
    });

    const model = buildRoomFieldModel(mockController(), room, "metric");

    expect(model.fields.find((f) => f.key === "perimeter")!.value).toBe("1600 cm");
    expect(model.fields.find((f) => f.key === "pointCount")!.value).toBe("6");
    // Bounding box (400x400) is larger than the L-shape's own footprint —
    // the point count is what tells the reader this is a shape, not a bug.
    expect(model.fields.find((f) => f.key === "boundingWidth")!.value).toBe("400 cm");
    expect(model.fields.find((f) => f.key === "boundingDepth")!.value).toBe("400 cm");
  });

  it("is unaffected by a collinear point along a straight edge", () => {
    const withoutCollinear = buildRoomFieldModel(
      mockController(),
      mockRoom({
        getPoints: () => [
          [0, 0],
          [300, 0],
          [300, 200],
          [0, 200],
        ],
      }),
      "metric",
    );
    const withCollinear = buildRoomFieldModel(
      mockController(),
      mockRoom({
        getPoints: () => [
          [0, 0],
          [150, 0],
          [300, 0],
          [300, 200],
          [0, 200],
        ],
        getPointCount: () => 5,
      }),
      "metric",
    );

    expect(withCollinear.fields.find((f) => f.key === "perimeter")!.value).toBe(
      withoutCollinear.fields.find((f) => f.key === "perimeter")!.value,
    );
    expect(withCollinear.fields.find((f) => f.key === "pointCount")!.value).toBe("5");
  });

  it("derives bounding-box width and depth from the engine's own bounds accessors, not recomputed", () => {
    const room = mockRoom({
      getBoundsMinimumCoordinates: () => [10, 20],
      getBoundsMaximumCoordinates: () => [410, 320],
    });

    const model = buildRoomFieldModel(mockController(), room, "metric");

    expect(model.fields.find((f) => f.key === "boundingWidth")!.value).toBe("400 cm");
    expect(model.fields.find((f) => f.key === "boundingDepth")!.value).toBe("300 cm");
  });

  it("shows the point count as a plain number, not a length", () => {
    const room = mockRoom({ getPointCount: () => 8 });

    const model = buildRoomFieldModel(mockController(), room, "metric");

    expect(model.fields.find((f) => f.key === "pointCount")!.value).toBe("8");
  });

  it("converts length fields to the imperial unit system", () => {
    const room = mockRoom({
      getBoundsMinimumCoordinates: () => [0, 0],
      getBoundsMaximumCoordinates: () => [254, 127],
      getPoints: () => [
        [0, 0],
        [254, 0],
        [254, 127],
        [0, 127],
      ],
    });

    const model = buildRoomFieldModel(mockController(), room, "imperial");

    expect(model.fields.find((f) => f.key === "boundingWidth")!.label).toBe("Bounding-box width (in)");
    expect(model.fields.find((f) => f.key === "boundingWidth")!.value).toBe("100 in");
    expect(model.fields.find((f) => f.key === "boundingDepth")!.value).toBe("50 in");
  });
});

describe("applyRoomFieldEdits", () => {
  it("writes an edited name back through the controller", () => {
    const controller = mockController();
    const edits: RoomFieldEdit[] = [{ key: "name", rawText: "Kitchen" }];

    applyRoomFieldEdits(controller, edits);

    expect(controller.setName).toHaveBeenCalledWith("Kitchen");
  });

  it("trims whitespace before writing the name back", () => {
    const controller = mockController();
    const edits: RoomFieldEdit[] = [{ key: "name", rawText: "  Kitchen  " }];

    applyRoomFieldEdits(controller, edits);

    expect(controller.setName).toHaveBeenCalledWith("Kitchen");
  });

  it("clears the name to null when edited down to an empty string", () => {
    const controller = mockController();
    const edits: RoomFieldEdit[] = [{ key: "name", rawText: "   " }];

    applyRoomFieldEdits(controller, edits);

    expect(controller.setName).toHaveBeenCalledWith(null);
  });

  it("calls no setters at all when there are no edits (an untouched name is never written back)", () => {
    const controller = mockController();

    applyRoomFieldEdits(controller, []);

    expect(controller.setName).not.toHaveBeenCalled();
  });
});
