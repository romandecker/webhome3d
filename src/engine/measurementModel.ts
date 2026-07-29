import { formatLength, measureDistanceCm, type UnitSystem } from "./dimensions.ts";

/** A raw world-space plan point, in centimetres (see dimensions.ts). No snapping — see issue #26. */
export interface MeasurementPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * idle -> placing-start -> placing-end -> complete, with cancel from either
 * floating state back to idle and measure-again from complete back to
 * placing-start (see issue #26). `candidate` is the point currently under the
 * fixed screen-center pin, re-supplied on every pan/zoom tick by the caller —
 * null until the caller has a first value to report.
 */
export type MeasurementState =
  | { readonly status: "idle" }
  | { readonly status: "placing-start"; readonly candidate: MeasurementPoint | null }
  | {
      readonly status: "placing-end";
      readonly start: MeasurementPoint;
      readonly candidate: MeasurementPoint | null;
    }
  | { readonly status: "complete"; readonly start: MeasurementPoint; readonly end: MeasurementPoint };

export function idleMeasurement(): MeasurementState {
  return { status: "idle" };
}

/** Only reachable from idle in the UI (the toolbar button), but callable unconditionally here. */
export function startMeasurement(): MeasurementState {
  return { status: "placing-start", candidate: null };
}

/** No-op outside the two floating states — nothing to update in idle/complete. */
export function updateMeasurementCandidate(
  state: MeasurementState,
  candidate: MeasurementPoint,
): MeasurementState {
  if (state.status === "placing-start") return { status: "placing-start", candidate };
  if (state.status === "placing-end") return { ...state, candidate };
  return state;
}

/** No-op without a candidate yet — the UI's confirm control has nothing to lock in. */
export function confirmMeasurementPoint(state: MeasurementState): MeasurementState {
  if (state.status === "placing-start" && state.candidate) {
    return { status: "placing-end", start: state.candidate, candidate: null };
  }
  if (state.status === "placing-end" && state.candidate) {
    return { status: "complete", start: state.start, end: state.candidate };
  }
  return state;
}

/** Only the two floating states have anything in progress to abort. */
export function cancelMeasurement(state: MeasurementState): MeasurementState {
  if (state.status === "placing-start" || state.status === "placing-end") {
    return idleMeasurement();
  }
  return state;
}

/** Only reachable from complete — discards the finished line and starts over. */
export function measureAgain(state: MeasurementState): MeasurementState {
  if (state.status === "complete") {
    return startMeasurement();
  }
  return state;
}

/** Exiting Measurement mode entirely (the toolbar toggle) always discards whatever was in progress. */
export function exitMeasurement(): MeasurementState {
  return idleMeasurement();
}

/** Distance between the confirmed start and the end point's live candidate, or null before either exists. */
export function getMeasurementLiveDistanceCm(state: MeasurementState): number | null {
  if (state.status !== "placing-end" || !state.candidate) return null;
  return measureDistanceCm(state.start.x, state.start.y, state.candidate.x, state.candidate.y);
}

/** Distance between the two confirmed points, or null before completion. */
export function getMeasurementFinalDistanceCm(state: MeasurementState): number | null {
  if (state.status !== "complete") return null;
  return measureDistanceCm(state.start.x, state.start.y, state.end.x, state.end.y);
}

export function formatMeasurementLiveDistance(state: MeasurementState, unit: UnitSystem): string | null {
  const distanceCm = getMeasurementLiveDistanceCm(state);
  return distanceCm === null ? null : formatLength(distanceCm, unit);
}

export function formatMeasurementFinalDistance(state: MeasurementState, unit: UnitSystem): string | null {
  const distanceCm = getMeasurementFinalDistanceCm(state);
  return distanceCm === null ? null : formatLength(distanceCm, unit);
}
