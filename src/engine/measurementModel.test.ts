import { describe, expect, it } from "vitest";
import {
  cancelMeasurement,
  confirmMeasurementPoint,
  exitMeasurement,
  formatMeasurementFinalDistance,
  formatMeasurementLiveDistance,
  getMeasurementFinalDistanceCm,
  getMeasurementLiveDistanceCm,
  idleMeasurement,
  measureAgain,
  startMeasurement,
  updateMeasurementCandidate,
  type MeasurementState,
} from "./measurementModel.ts";

describe("idleMeasurement", () => {
  it("returns the idle state", () => {
    expect(idleMeasurement()).toEqual({ status: "idle" });
  });
});

describe("startMeasurement", () => {
  it("enters placing-start with no candidate yet", () => {
    expect(startMeasurement()).toEqual({ status: "placing-start", candidate: null });
  });
});

describe("updateMeasurementCandidate", () => {
  it("sets the candidate while placing the start point", () => {
    const state = updateMeasurementCandidate(startMeasurement(), { x: 10, y: 20 });
    expect(state).toEqual({ status: "placing-start", candidate: { x: 10, y: 20 } });
  });

  it("sets the candidate while placing the end point, keeping the confirmed start", () => {
    const placingEnd: MeasurementState = {
      status: "placing-end",
      start: { x: 0, y: 0 },
      candidate: null,
    };
    const state = updateMeasurementCandidate(placingEnd, { x: 30, y: 40 });
    expect(state).toEqual({
      status: "placing-end",
      start: { x: 0, y: 0 },
      candidate: { x: 30, y: 40 },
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

describe("confirmMeasurementPoint", () => {
  it("locks the candidate in as the start point and moves to placing-end", () => {
    const placingStart = updateMeasurementCandidate(startMeasurement(), { x: 10, y: 20 });
    expect(confirmMeasurementPoint(placingStart)).toEqual({
      status: "placing-end",
      start: { x: 10, y: 20 },
      candidate: null,
    });
  });

  it("locks the candidate in as the end point and moves to complete", () => {
    const placingEnd: MeasurementState = {
      status: "placing-end",
      start: { x: 0, y: 0 },
      candidate: { x: 30, y: 40 },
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
  it("restarts at placing-start, discarding the completed line", () => {
    const complete: MeasurementState = {
      status: "complete",
      start: { x: 0, y: 0 },
      end: { x: 3, y: 4 },
    };
    expect(measureAgain(complete)).toEqual({ status: "placing-start", candidate: null });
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
    };
    expect(getMeasurementLiveDistanceCm(placingEnd)).toBe(500);
  });

  it("returns null before the end point has a candidate", () => {
    const placingEnd: MeasurementState = { status: "placing-end", start: { x: 0, y: 0 }, candidate: null };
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
