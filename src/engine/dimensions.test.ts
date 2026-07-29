import { describe, expect, it } from "vitest";
import type {
  Home,
  HomePieceOfFurniture,
  Room,
  Wall,
} from "sweethome3dts/SweetHome3D";
import {
  formatAreaM2,
  formatArea,
  formatFurnitureHeadline,
  formatLength,
  formatLengthCm,
  formatRoomHeadline,
  formatTotalFloorArea,
  formatWallHeadline,
  getFurnitureDimensions,
  getFurnitureLabel,
  getRoomDimensions,
  getRoomLabel,
  getTotalFloorAreaM2,
  getWallDimensions,
  getWallLabel,
  isLengthWithinBounds,
  lengthToEditableValue,
  measureDistanceCm,
  parseLength,
} from "./dimensions.js";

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

function mockFurniture(
  overrides: Partial<HomePieceOfFurniture> = {},
): HomePieceOfFurniture {
  return {
    getName: () => "Sofa",
    getWidth: () => 200,
    getDepth: () => 90,
    getHeight: () => 85,
    ...overrides,
  } as HomePieceOfFurniture;
}

function mockHome(rooms: Room[]): Home {
  return {
    getRooms: () => rooms,
  } as Home;
}

describe("formatLengthCm", () => {
  it("appends the cm unit", () => {
    expect(formatLengthCm(300)).toBe("300 cm");
  });

  it("rounds to 1 decimal place", () => {
    expect(formatLengthCm(300.456)).toBe("300.5 cm");
  });

  it("handles zero", () => {
    expect(formatLengthCm(0)).toBe("0 cm");
  });
});

describe("formatAreaM2", () => {
  it("converts cm² to m² and appends the unit", () => {
    // 200,000 cm² = 20 m²
    expect(formatAreaM2(200_000)).toBe("20 m²");
  });

  it("rounds to 1 decimal place", () => {
    // 245,678 cm² = 24.5678 m² -> 24.6 m²
    expect(formatAreaM2(245_678)).toBe("24.6 m²");
  });

  it("handles zero", () => {
    expect(formatAreaM2(0)).toBe("0 m²");
  });
});

describe("getWallDimensions", () => {
  it("extracts length, thickness, and height from a wall", () => {
    const wall = mockWall({
      getLength: () => 415.3,
      getThickness: () => 12,
      getHeight: () => 250,
    });

    expect(getWallDimensions(wall)).toEqual({
      kind: "wall",
      lengthCm: 415.3,
      thicknessCm: 12,
      heightCm: 250,
    });
  });

  it("allows a null height (wall uses the home's default level height)", () => {
    const wall = mockWall({ getHeight: () => null });

    expect(getWallDimensions(wall).heightCm).toBeNull();
  });
});

describe("getRoomDimensions", () => {
  it("extracts the name and area from a room", () => {
    const room = mockRoom({ getName: () => "Kitchen", getArea: () => 150_000 });

    expect(getRoomDimensions(room)).toEqual({
      kind: "room",
      name: "Kitchen",
      areaCm2: 150_000,
      perimeterCm: 1000,
      boundingWidthCm: 300,
      boundingDepthCm: 200,
      pointCount: 4,
    });
  });

  it("allows a null name (unnamed room)", () => {
    const room = mockRoom({ getName: () => null });

    expect(getRoomDimensions(room).name).toBeNull();
  });

  it("derives the perimeter by summing consecutive edges of a rectangle", () => {
    const room = mockRoom({
      getPoints: () => [
        [0, 0],
        [300, 0],
        [300, 200],
        [0, 200],
      ],
    });

    expect(getRoomDimensions(room).perimeterCm).toBe(1000);
  });

  it("derives the perimeter of an L-shaped room from every edge", () => {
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
    });

    expect(getRoomDimensions(room).perimeterCm).toBe(1600);
  });

  it("leaves the perimeter unchanged when a collinear point sits along a straight edge", () => {
    const rectangle = mockRoom({
      getPoints: () => [
        [0, 0],
        [300, 0],
        [300, 200],
        [0, 200],
      ],
    });
    const withCollinearPoint = mockRoom({
      getPoints: () => [
        [0, 0],
        [150, 0],
        [300, 0],
        [300, 200],
        [0, 200],
      ],
      getPointCount: () => 5,
    });

    expect(getRoomDimensions(withCollinearPoint).perimeterCm).toBe(
      getRoomDimensions(rectangle).perimeterCm,
    );
  });

  it("derives bounding-box width and depth from the engine's own bounds accessors, not the point list", () => {
    const room = mockRoom({
      getBoundsMinimumCoordinates: () => [10, 20],
      getBoundsMaximumCoordinates: () => [410, 320],
    });

    const dims = getRoomDimensions(room);

    expect(dims.boundingWidthCm).toBe(400);
    expect(dims.boundingDepthCm).toBe(300);
  });

  it("reports a point count that lets a bounding box larger than the room read as an L-shape, not a bug", () => {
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

    const dims = getRoomDimensions(room);

    expect(dims.pointCount).toBe(6);
    expect(dims.boundingWidthCm).toBe(400);
    expect(dims.boundingDepthCm).toBe(400);
  });
});

describe("getFurnitureDimensions", () => {
  it("extracts name, width, depth, and height from a furniture piece", () => {
    const piece = mockFurniture({
      getName: () => "Dining Table",
      getWidth: () => 180,
      getDepth: () => 90,
      getHeight: () => 75,
    });

    expect(getFurnitureDimensions(piece)).toEqual({
      kind: "furniture",
      name: "Dining Table",
      widthCm: 180,
      depthCm: 90,
      heightCm: 75,
    });
  });
});

describe("measureDistanceCm", () => {
  it("computes the Euclidean distance between two points", () => {
    // classic 3-4-5 triangle
    expect(measureDistanceCm(0, 0, 300, 400)).toBe(500);
  });

  it("returns 0 for identical points", () => {
    expect(measureDistanceCm(120, 45, 120, 45)).toBe(0);
  });

  it("handles negative coordinates", () => {
    expect(measureDistanceCm(-100, -100, 200, -100)).toBe(300);
  });
});

describe("getTotalFloorAreaM2", () => {
  it("sums the area of multiple rooms and converts to m²", () => {
    const home = mockHome([
      mockRoom({ getArea: () => 150_000 }), // 15 m²
      mockRoom({ getArea: () => 100_000 }), // 10 m²
    ]);

    expect(getTotalFloorAreaM2(home)).toBe(25);
  });

  it("returns 0 for a home with no rooms", () => {
    const home = mockHome([]);

    expect(getTotalFloorAreaM2(home)).toBe(0);
  });
});

describe("formatTotalFloorArea", () => {
  it("formats in m² for the metric unit system", () => {
    const home = mockHome([mockRoom({ getArea: () => 200_000 })]); // 20 m²

    expect(formatTotalFloorArea(home, "metric")).toBe("20 m²");
  });

  it("formats in sq ft for the imperial unit system", () => {
    // 1 m² = 200,000 cm²; 20 m² ≈ 215.3 sq ft
    const home = mockHome([mockRoom({ getArea: () => 200_000 })]);

    expect(formatTotalFloorArea(home, "imperial")).toBe("215.3 sq ft");
  });

  it("returns 0 sq ft for a home with no rooms in imperial", () => {
    const home = mockHome([]);

    expect(formatTotalFloorArea(home, "imperial")).toBe("0 sq ft");
  });
});

describe("formatLength", () => {
  it("formats in centimetres for the metric unit system", () => {
    expect(formatLength(415.3, "metric")).toBe("415.3 cm");
  });

  it("converts to inches for the imperial unit system", () => {
    // 254 cm = 100 in exactly
    expect(formatLength(254, "imperial")).toBe("100 in");
  });

  it("rounds imperial to 1 decimal place", () => {
    // 300 cm / 2.54 = 118.1102... -> 118.1 in
    expect(formatLength(300, "imperial")).toBe("118.1 in");
  });
});

describe("formatArea", () => {
  it("formats in m² for the metric unit system", () => {
    expect(formatArea(200_000, "metric")).toBe("20 m²");
  });

  it("formats in sq ft for the imperial unit system", () => {
    expect(formatArea(200_000, "imperial")).toBe("215.3 sq ft");
  });
});

describe("getWallLabel", () => {
  it("is always the type name, since walls have no name in the engine's model", () => {
    expect(getWallLabel()).toBe("Wall");
  });
});

describe("getRoomLabel", () => {
  it("returns the room's name when it has one", () => {
    const room = mockRoom({ getName: () => "Kitchen" });

    expect(getRoomLabel(room)).toBe("Kitchen");
  });

  it("falls back to the type name for an unnamed room", () => {
    const room = mockRoom({ getName: () => null });

    expect(getRoomLabel(room)).toBe("Room");
  });
});

describe("getFurnitureLabel", () => {
  it("returns the piece's name when it has one", () => {
    const piece = mockFurniture({ getName: () => "Sofa" });

    expect(getFurnitureLabel(piece)).toBe("Sofa");
  });

  it("falls back to the type name for a piece with an empty name", () => {
    const piece = mockFurniture({ getName: () => "" });

    expect(getFurnitureLabel(piece)).toBe("Furniture");
  });
});

describe("formatWallHeadline", () => {
  it("shows length and thickness in the active unit", () => {
    const wall = mockWall({ getLength: () => 300, getThickness: () => 10 });

    expect(formatWallHeadline(wall, "metric")).toBe("300 cm × 10 cm");
  });

  it("follows the imperial unit setting", () => {
    const wall = mockWall({ getLength: () => 254, getThickness: () => 25.4 });

    expect(formatWallHeadline(wall, "imperial")).toBe("100 in × 10 in");
  });
});

describe("formatRoomHeadline", () => {
  it("shows the area in the active unit", () => {
    const room = mockRoom({ getArea: () => 200_000 });

    expect(formatRoomHeadline(room, "metric")).toBe("20 m²");
  });

  it("follows the imperial unit setting", () => {
    const room = mockRoom({ getArea: () => 200_000 });

    expect(formatRoomHeadline(room, "imperial")).toBe("215.3 sq ft");
  });
});

describe("lengthToEditableValue", () => {
  it("returns a plain rounded number in centimetres for the metric unit system", () => {
    expect(lengthToEditableValue(415.34, "metric")).toBe(415.3);
  });

  it("converts to inches for the imperial unit system", () => {
    // 254 cm = 100 in exactly
    expect(lengthToEditableValue(254, "imperial")).toBe(100);
  });

  it("rounds imperial to 1 decimal place", () => {
    expect(lengthToEditableValue(300, "imperial")).toBe(118.1);
  });
});

describe("parseLength", () => {
  it("is the inverse of lengthToEditableValue for the metric unit system", () => {
    expect(parseLength("415.3", "metric")).toBe(415.3);
  });

  it("is the inverse of lengthToEditableValue for the imperial unit system", () => {
    // 100 in = 254 cm exactly
    expect(parseLength("100", "imperial")).toBe(254);
  });

  it("returns null for unparseable text", () => {
    expect(parseLength("abc", "metric")).toBeNull();
  });

  it("returns null for an empty string", () => {
    expect(parseLength("", "metric")).toBeNull();
  });

  it("returns null for whitespace-only text", () => {
    expect(parseLength("   ", "metric")).toBeNull();
  });

  it("accepts a leading negative sign (furniture X/Y can be negative)", () => {
    expect(parseLength("-12.5", "metric")).toBe(-12.5);
  });
});

describe("isLengthWithinBounds", () => {
  it("accepts a length within the given minimum and maximum", () => {
    expect(isLengthWithinBounds(500, 0.1, 1000)).toBe(true);
  });

  it("rejects a length below the minimum", () => {
    expect(isLengthWithinBounds(5, 10, 100_000)).toBe(false);
  });

  it("rejects a length above the maximum", () => {
    expect(isLengthWithinBounds(1000.1, 0.1, 1000)).toBe(false);
  });

  it("accepts a length exactly at the boundary", () => {
    expect(isLengthWithinBounds(10, 10, 1000)).toBe(true);
    expect(isLengthWithinBounds(1000, 10, 1000)).toBe(true);
  });

  it("accepts a negative value when the minimum is negative (furniture X/Y)", () => {
    expect(isLengthWithinBounds(-500, -1000, 1000)).toBe(true);
  });
});

describe("formatFurnitureHeadline", () => {
  it("shows width, depth and height in the active unit", () => {
    const piece = mockFurniture({
      getWidth: () => 200,
      getDepth: () => 90,
      getHeight: () => 85,
    });

    expect(formatFurnitureHeadline(piece, "metric")).toBe(
      "200 cm × 90 cm × 85 cm",
    );
  });

  it("follows the imperial unit setting", () => {
    const piece = mockFurniture({
      getWidth: () => 254,
      getDepth: () => 127,
      getHeight: () => 25.4,
    });

    expect(formatFurnitureHeadline(piece, "imperial")).toBe(
      "100 in × 50 in × 10 in",
    );
  });
});
