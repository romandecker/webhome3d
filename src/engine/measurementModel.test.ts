import { describe, expect, it } from "vitest";
import {
  cancelMeasurement,
  confirmMeasurementPoint,
  DEFAULT_SNAP_THRESHOLD_CM,
  exitMeasurement,
  formatMeasurementFinalDistance,
  formatMeasurementLiveDistance,
  getMeasurementFinalDistanceCm,
  getMeasurementLiveDistanceCm,
  idleMeasurement,
  measureAgain,
  resolveMeasurementPoint,
  startMeasurement,
  toggleSnap,
  updateMeasurementCandidate,
  type SnapFurniture,
  type SnapHome,
  type SnapRoom,
  type SnapWall,
  type MeasurementState,
} from "./measurementModel.ts";

describe("idleMeasurement", () => {
  it("returns the idle state", () => {
    expect(idleMeasurement()).toEqual({ status: "idle" });
  });
});

describe("startMeasurement", () => {
  it("enters placing-start with no candidate yet and snapping on", () => {
    expect(startMeasurement()).toEqual({ status: "placing-start", candidate: null, snapEnabled: true });
  });
});

describe("updateMeasurementCandidate", () => {
  it("sets the candidate while placing the start point", () => {
    const state = updateMeasurementCandidate(startMeasurement(), { x: 10, y: 20 });
    expect(state).toEqual({ status: "placing-start", candidate: { x: 10, y: 20 }, snapEnabled: true });
  });

  it("sets the candidate while placing the end point, keeping the confirmed start", () => {
    const placingEnd: MeasurementState = {
      status: "placing-end",
      start: { x: 0, y: 0 },
      candidate: null,
      snapEnabled: true,
    };
    const state = updateMeasurementCandidate(placingEnd, { x: 30, y: 40 });
    expect(state).toEqual({
      status: "placing-end",
      start: { x: 0, y: 0 },
      candidate: { x: 30, y: 40 },
      snapEnabled: true,
    });
  });

  it("is a no-op in idle", () => {
    expect(updateMeasurementCandidate(idleMeasurement(), { x: 1, y: 1 })).toEqual(idleMeasurement());
  });

  it("is a no-op once complete", () => {
    const complete: MeasurementState = {
      status: "complete",
      start: { x: 0, y: 0 },
      end: { x: 3, y: 4 },
    };
    expect(updateMeasurementCandidate(complete, { x: 9, y: 9 })).toEqual(complete);
  });
});

describe("toggleSnap", () => {
  it("flips snapEnabled while placing the start point", () => {
    expect(toggleSnap(startMeasurement())).toEqual({
      status: "placing-start",
      candidate: null,
      snapEnabled: false,
    });
  });

  it("flips snapEnabled back on when toggled twice", () => {
    expect(toggleSnap(toggleSnap(startMeasurement()))).toEqual(startMeasurement());
  });

  it("flips snapEnabled while placing the end point", () => {
    const placingEnd: MeasurementState = {
      status: "placing-end",
      start: { x: 0, y: 0 },
      candidate: null,
      snapEnabled: true,
    };
    expect(toggleSnap(placingEnd)).toEqual({ ...placingEnd, snapEnabled: false });
  });

  it("is a no-op in idle", () => {
    expect(toggleSnap(idleMeasurement())).toEqual(idleMeasurement());
  });

  it("is a no-op once complete", () => {
    const complete: MeasurementState = {
      status: "complete",
      start: { x: 0, y: 0 },
      end: { x: 3, y: 4 },
    };
    expect(toggleSnap(complete)).toEqual(complete);
  });
});

describe("confirmMeasurementPoint", () => {
  it("locks the candidate in as the start point, moves to placing-end, and carries snapEnabled over", () => {
    const placingStart = toggleSnap(updateMeasurementCandidate(startMeasurement(), { x: 10, y: 20 }));
    expect(confirmMeasurementPoint(placingStart)).toEqual({
      status: "placing-end",
      start: { x: 10, y: 20 },
      candidate: null,
      snapEnabled: false,
    });
  });

  it("locks the candidate in as the end point and moves to complete", () => {
    const placingEnd: MeasurementState = {
      status: "placing-end",
      start: { x: 0, y: 0 },
      candidate: { x: 30, y: 40 },
      snapEnabled: true,
    };
    expect(confirmMeasurementPoint(placingEnd)).toEqual({
      status: "complete",
      start: { x: 0, y: 0 },
      end: { x: 30, y: 40 },
    });
  });

  it("is a no-op without a candidate to confirm", () => {
    expect(confirmMeasurementPoint(startMeasurement())).toEqual(startMeasurement());
  });

  it("is a no-op in idle", () => {
    expect(confirmMeasurementPoint(idleMeasurement())).toEqual(idleMeasurement());
  });
});

describe("cancelMeasurement", () => {
  it("returns to idle from placing-start", () => {
    expect(cancelMeasurement(startMeasurement())).toEqual(idleMeasurement());
  });

  it("returns to idle from placing-end", () => {
    const placingEnd: MeasurementState = {
      status: "placing-end",
      start: { x: 0, y: 0 },
      candidate: { x: 30, y: 40 },
      snapEnabled: true,
    };
    expect(cancelMeasurement(placingEnd)).toEqual(idleMeasurement());
  });

  it("is a no-op once complete", () => {
    const complete: MeasurementState = {
      status: "complete",
      start: { x: 0, y: 0 },
      end: { x: 3, y: 4 },
    };
    expect(cancelMeasurement(complete)).toEqual(complete);
  });
});

describe("measureAgain", () => {
  it("restarts at placing-start with snapping reset on, discarding the completed line", () => {
    const complete: MeasurementState = {
      status: "complete",
      start: { x: 0, y: 0 },
      end: { x: 3, y: 4 },
    };
    expect(measureAgain(complete)).toEqual({ status: "placing-start", candidate: null, snapEnabled: true });
  });

  it("is a no-op outside complete", () => {
    expect(measureAgain(startMeasurement())).toEqual(startMeasurement());
  });
});

describe("exitMeasurement", () => {
  it("always returns idle", () => {
    expect(exitMeasurement()).toEqual(idleMeasurement());
  });
});

describe("getMeasurementLiveDistanceCm", () => {
  it("computes the distance between the confirmed start and the live candidate", () => {
    const placingEnd: MeasurementState = {
      status: "placing-end",
      start: { x: 0, y: 0 },
      candidate: { x: 300, y: 400 },
      snapEnabled: true,
    };
    expect(getMeasurementLiveDistanceCm(placingEnd)).toBe(500);
  });

  it("returns null before the end point has a candidate", () => {
    const placingEnd: MeasurementState = {
      status: "placing-end",
      start: { x: 0, y: 0 },
      candidate: null,
      snapEnabled: true,
    };
    expect(getMeasurementLiveDistanceCm(placingEnd)).toBeNull();
  });

  it("returns null while still placing the start point", () => {
    expect(getMeasurementLiveDistanceCm(startMeasurement())).toBeNull();
  });
});

describe("getMeasurementFinalDistanceCm", () => {
  it("computes the distance between the two confirmed points", () => {
    const complete: MeasurementState = {
      status: "complete",
      start: { x: 0, y: 0 },
      end: { x: 300, y: 400 },
    };
    expect(getMeasurementFinalDistanceCm(complete)).toBe(500);
  });

  it("returns null before completion", () => {
    expect(getMeasurementFinalDistanceCm(startMeasurement())).toBeNull();
  });
});

describe("formatMeasurementLiveDistance", () => {
  it("formats in the given unit system", () => {
    const placingEnd: MeasurementState = {
      status: "placing-end",
      start: { x: 0, y: 0 },
      candidate: { x: 300, y: 400 },
      snapEnabled: true,
    };
    expect(formatMeasurementLiveDistance(placingEnd, "metric")).toBe("500 cm");
    expect(formatMeasurementLiveDistance(placingEnd, "imperial")).toBe("196.9 in");
  });

  it("returns null when there's nothing to measure yet", () => {
    expect(formatMeasurementLiveDistance(startMeasurement(), "metric")).toBeNull();
  });
});

describe("formatMeasurementFinalDistance", () => {
  it("formats in the given unit system", () => {
    const complete: MeasurementState = {
      status: "complete",
      start: { x: 0, y: 0 },
      end: { x: 300, y: 400 },
    };
    expect(formatMeasurementFinalDistance(complete, "metric")).toBe("500 cm");
  });

  it("returns null before completion", () => {
    expect(formatMeasurementFinalDistance(startMeasurement(), "metric")).toBeNull();
  });
});

describe("resolveMeasurementPoint", () => {
  function mockWall(xStart: number, yStart: number, xEnd: number, yEnd: number): SnapWall {
    return {
      getXStart: () => xStart,
      getYStart: () => yStart,
      getXEnd: () => xEnd,
      getYEnd: () => yEnd,
    };
  }

  function mockRoom(points: readonly (readonly [number, number])[]): SnapRoom {
    return { getPoints: () => points };
  }

  function mockFurniture(x: number, y: number, width: number, depth: number, angle = 0): SnapFurniture {
    return {
      getX: () => x,
      getY: () => y,
      getWidthInPlan: () => width,
      getDepthInPlan: () => depth,
      getAngle: () => angle,
    };
  }

  function mockHome(
    walls: readonly SnapWall[] = [],
    rooms: readonly SnapRoom[] = [],
    furniture: readonly SnapFurniture[] = [],
  ): SnapHome {
    return {
      getWalls: () => walls,
      getRooms: () => rooms,
      getFurniture: () => furniture,
    };
  }

  it("returns the raw point unchanged when snapping is disabled, even with a target in range", () => {
    const home = mockHome([mockWall(0, 0, 100, 0)]);
    expect(resolveMeasurementPoint({ x: 2, y: 2 }, home, false, DEFAULT_SNAP_THRESHOLD_CM)).toEqual({
      x: 2,
      y: 2,
    });
  });

  it("snaps to a wall endpoint within the threshold", () => {
    const home = mockHome([mockWall(0, 0, 300, 0)]);
    expect(resolveMeasurementPoint({ x: 3, y: 4 }, home, true, 10)).toEqual({ x: 0, y: 0 });
  });

  it("snaps to a room vertex within the threshold", () => {
    const home = mockHome(
      [],
      [
        mockRoom([
          [500, 500],
          [600, 500],
          [600, 600],
          [500, 600],
        ]),
      ],
    );
    expect(resolveMeasurementPoint({ x: 604, y: 500 }, home, true, 10)).toEqual({ x: 600, y: 500 });
  });

  it("snaps to an axis-aligned furniture bounding-box corner within the threshold", () => {
    const home = mockHome([], [], [mockFurniture(100, 100, 40, 20)]);
    // Bounding box corners at (80,90), (120,90), (120,110), (80,110).
    expect(resolveMeasurementPoint({ x: 118, y: 92 }, home, true, 10)).toEqual({ x: 120, y: 90 });
  });

  it("accounts for furniture rotation when computing bounding-box corners", () => {
    // A 40x20 piece centred at the origin, rotated 90 degrees: its corners
    // swap axes, landing at (±10, ±20) instead of the unrotated (±20, ±10).
    const home = mockHome([], [], [mockFurniture(0, 0, 40, 20, Math.PI / 2)]);
    const resolved = resolveMeasurementPoint({ x: 9, y: 19 }, home, true, 5);
    expect(resolved.x).toBeCloseTo(10);
    expect(resolved.y).toBeCloseTo(20);
  });

  it("picks the closest of several candidates within threshold", () => {
    const home = mockHome(
      [mockWall(0, 0, 0, 0)],
      [mockRoom([[5, 5]])],
      [mockFurniture(9, 9, 0, 0)],
    );
    // Wall endpoint at distance ~1.41, room vertex at ~7.07, furniture
    // corner (degenerate 0x0 box) at ~12.7 — the wall endpoint wins.
    expect(resolveMeasurementPoint({ x: 1, y: 1 }, home, true, 20)).toEqual({ x: 0, y: 0 });
  });

  it("falls back to the raw point when nothing is within threshold", () => {
    const home = mockHome([mockWall(1000, 1000, 1100, 1000)]);
    expect(resolveMeasurementPoint({ x: 0, y: 0 }, home, true, 10)).toEqual({ x: 0, y: 0 });
  });

  it("falls back to the raw point with no geometry at all", () => {
    const home = mockHome();
    expect(resolveMeasurementPoint({ x: 42, y: 17 }, home, true, DEFAULT_SNAP_THRESHOLD_CM)).toEqual({
      x: 42,
      y: 17,
    });
  });
});
