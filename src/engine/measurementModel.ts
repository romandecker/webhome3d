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
 * null until the caller has a first value to report; the caller resolves it
 * against snap geometry first (see resolveMeasurementPoint, issue #27) when
 * `snapEnabled` is true. `snapEnabled` defaults on for every fresh
 * placing-start (both the initial entry and "measure again") and carries
 * through to placing-end unchanged — only the toolbar's mode entry resets it,
 * not each point.
 */
export type MeasurementState =
  | { readonly status: "idle" }
  | { readonly status: "placing-start"; readonly candidate: MeasurementPoint | null; readonly snapEnabled: boolean }
  | {
      readonly status: "placing-end";
      readonly start: MeasurementPoint;
      readonly candidate: MeasurementPoint | null;
      readonly snapEnabled: boolean;
    }
  | { readonly status: "complete"; readonly start: MeasurementPoint; readonly end: MeasurementPoint };

export function idleMeasurement(): MeasurementState {
  return { status: "idle" };
}

/** Only reachable from idle in the UI (the toolbar button), but callable unconditionally here. */
export function startMeasurement(): MeasurementState {
  return { status: "placing-start", candidate: null, snapEnabled: true };
}

/** No-op outside the two floating states — nothing to update in idle/complete. */
export function updateMeasurementCandidate(
  state: MeasurementState,
  candidate: MeasurementPoint,
): MeasurementState {
  if (state.status === "placing-start" || state.status === "placing-end") {
    return { ...state, candidate };
  }
  return state;
}

/** No-op outside the two floating states — nothing to toggle in idle/complete. */
export function toggleSnap(state: MeasurementState): MeasurementState {
  if (state.status === "placing-start" || state.status === "placing-end") {
    return { ...state, snapEnabled: !state.snapEnabled };
  }
  return state;
}

/** No-op without a candidate yet — the UI's confirm control has nothing to lock in. */
export function confirmMeasurementPoint(state: MeasurementState): MeasurementState {
  if (state.status === "placing-start" && state.candidate) {
    return {
      status: "placing-end",
      start: state.candidate,
      candidate: null,
      snapEnabled: state.snapEnabled,
    };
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

/**
 * Structural (not nominal) subsets of the vendor `Wall`/`Room`/
 * `HomePieceOfFurniture`/`Home` classes (see vendor-types.d.ts) — narrowed to
 * exactly what snap resolution reads, so tests can hand-build plain mock
 * geometry objects instead of the full vendor classes (see issue #27).
 */
export interface SnapWall {
  getXStart(): number;
  getYStart(): number;
  getXEnd(): number;
  getYEnd(): number;
}

export interface SnapRoom {
  getPoints(): readonly (readonly [number, number])[];
}

export interface SnapFurniture {
  getX(): number;
  getY(): number;
  getAngle(): number;
  getWidthInPlan(): number;
  getDepthInPlan(): number;
}

export interface SnapHome {
  getWalls(): readonly SnapWall[];
  getRooms(): readonly SnapRoom[];
  getFurniture(): readonly SnapFurniture[];
}

/** Snap-distance threshold for measurement placement, in centimetres (see issue #27). */
export const DEFAULT_SNAP_THRESHOLD_CM = 20;

/**
 * Resolves a raw candidate world point against the nearest wall endpoint,
 * room polygon vertex, or furniture bounding-box corner within
 * `thresholdCm`, or returns the raw point unchanged if snapping is disabled
 * or nothing is within range (see issue #27). Called by the caller on every
 * pan/zoom tick, for both the start and end placement steps.
 */
export function resolveMeasurementPoint(
  candidate: MeasurementPoint,
  home: SnapHome,
  snapEnabled: boolean,
  thresholdCm: number,
): MeasurementPoint {
  if (!snapEnabled) return candidate;

  let nearest: MeasurementPoint | null = null;
  let nearestDistanceCm = Infinity;
  for (const target of collectSnapTargets(home)) {
    const distanceCm = measureDistanceCm(candidate.x, candidate.y, target.x, target.y);
    if (distanceCm <= thresholdCm && distanceCm < nearestDistanceCm) {
      nearest = target;
      nearestDistanceCm = distanceCm;
    }
  }
  return nearest ?? candidate;
}

function collectSnapTargets(home: SnapHome): MeasurementPoint[] {
  const targets: MeasurementPoint[] = [];
  for (const wall of home.getWalls()) {
    targets.push({ x: wall.getXStart(), y: wall.getYStart() });
    targets.push({ x: wall.getXEnd(), y: wall.getYEnd() });
  }
  for (const room of home.getRooms()) {
    for (const [x, y] of room.getPoints()) {
      targets.push({ x, y });
    }
  }
  for (const piece of home.getFurniture()) {
    targets.push(...furnitureBoundingBoxCorners(piece));
  }
  return targets;
}

/** The piece's four bounding-box corners in world space, accounting for its rotation (radians, see HomePieceOfFurniture.getAngle). */
function furnitureBoundingBoxCorners(piece: SnapFurniture): MeasurementPoint[] {
  const halfWidth = piece.getWidthInPlan() / 2;
  const halfDepth = piece.getDepthInPlan() / 2;
  const angle = piece.getAngle();
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const localCorners: readonly (readonly [number, number])[] = [
    [-halfWidth, -halfDepth],
    [halfWidth, -halfDepth],
    [halfWidth, halfDepth],
    [-halfWidth, halfDepth],
  ];
  return localCorners.map(([dx, dy]) => ({
    x: piece.getX() + dx * cos - dy * sin,
    y: piece.getY() + dx * sin + dy * cos,
  }));
}
