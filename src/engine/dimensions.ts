import type {
  Home,
  HomePieceOfFurniture,
  Room,
  Wall,
} from "sweethome3dts/SweetHome3D";

/** SweetHome3D stores every length in centimeters internally. */
const CM_PER_METER = 100;
const CM_PER_FOOT = 30.48;
const CM_PER_INCH = CM_PER_FOOT / 12;

export type UnitSystem = "metric" | "imperial";

export function formatLengthCm(lengthCm: number): string {
  return `${round1(lengthCm)} cm`;
}

function formatLengthInches(lengthCm: number): string {
  return `${round1(lengthCm / CM_PER_INCH)} in`;
}

/** Length formatted in the given unit system — cm or inches. */
export function formatLength(lengthCm: number, unit: UnitSystem): string {
  return unit === "imperial" ? formatLengthInches(lengthCm) : formatLengthCm(lengthCm);
}

/**
 * A plain decimal in the active unit, with no unit suffix — the object
 * inspector's editable fields carry their unit in the field label instead
 * (see docs/adr/0002's parent spec), so the value itself must stay a bare
 * number an `<input>` can round-trip.
 */
export function lengthToEditableValue(lengthCm: number, unit: UnitSystem): number {
  return unit === "imperial" ? round1(lengthCm / CM_PER_INCH) : round1(lengthCm);
}

/**
 * Inverse of lengthToEditableValue: parses a plain decimal typed in the
 * active unit back to centimetres (the engine's own internal storage unit).
 * Returns null for anything that isn't a finite number, so the inspector can
 * reject it rather than writing back NaN.
 */
export function parseLength(text: string, unit: UnitSystem): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return null;
  return unit === "imperial" ? value * CM_PER_INCH : value;
}

/**
 * Structural shape of the engine's own LengthUnitValue bounds accessors
 * (see vendor-types.d.ts) — kept separate from UnitSystem because the
 * engine's real minimum/maximum (e.g. imperial's finer minimum granularity)
 * are an engine invariant we don't want to hand-duplicate, unlike the fixed
 * cm/inch conversion math above.
 */
export interface EngineLengthUnit {
  getMinimumLength(): number;
  getMaximumLength(): number;
  getMaximumElevation(): number;
}

/** Whether a length in centimetres falls within the given bounds (also in centimetres). */
export function isLengthWithinBounds(lengthCm: number, minCm: number, maxCm: number): boolean {
  return lengthCm >= minCm && lengthCm <= maxCm;
}

export function formatAreaM2(areaCm2: number): string {
  return `${round1(cm2ToM2(areaCm2))} m²`;
}

/** Area formatted in the given unit system — m² or sq ft. */
export function formatArea(areaCm2: number, unit: UnitSystem): string {
  return unit === "imperial" ? formatAreaSqFt(areaCm2) : formatAreaM2(areaCm2);
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function cm2ToM2(areaCm2: number): number {
  return areaCm2 / (CM_PER_METER * CM_PER_METER);
}

export interface WallDimensions {
  kind: "wall";
  lengthCm: number;
  thicknessCm: number;
  heightCm: number | null;
}

export function getWallDimensions(wall: Wall): WallDimensions {
  return {
    kind: "wall",
    lengthCm: wall.getLength(),
    thicknessCm: wall.getThickness(),
    heightCm: wall.getHeight(),
  };
}

/** Walls have no name in the engine's model — the selection strip always shows the type. */
export function getWallLabel(): string {
  return "Wall";
}

/** Headline measurement for the selection strip: length × thickness. */
export function formatWallHeadline(wall: Wall, unit: UnitSystem): string {
  const dims = getWallDimensions(wall);
  return `${formatLength(dims.lengthCm, unit)} × ${formatLength(dims.thicknessCm, unit)}`;
}

export interface RoomDimensions {
  kind: "room";
  name: string | null;
  areaCm2: number;
  /** Derived from the room's point list (the engine exposes no perimeter accessor) — see issue #14. */
  perimeterCm: number;
  /** From the engine's own bounds accessors, not recomputed from the point list. */
  boundingWidthCm: number;
  boundingDepthCm: number;
  pointCount: number;
}

export function getRoomDimensions(room: Room): RoomDimensions {
  const [minX, minY] = room.getBoundsMinimumCoordinates();
  const [maxX, maxY] = room.getBoundsMaximumCoordinates();
  return {
    kind: "room",
    name: room.getName(),
    areaCm2: room.getArea(),
    perimeterCm: perimeterOfPoints(room.getPoints()),
    boundingWidthCm: maxX - minX,
    boundingDepthCm: maxY - minY,
    pointCount: room.getPointCount(),
  };
}

/**
 * Sums consecutive edges of a closed polygon, wrapping back from the last
 * point to the first. Collinear points along a straight edge don't change
 * the result — the distances either side of a collinear point sum to the
 * same as the single edge they'd otherwise form.
 */
function perimeterOfPoints(points: readonly (readonly [number, number])[]): number {
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i]!;
    const [x2, y2] = points[(i + 1) % points.length]!;
    total += measureDistanceCm(x1, y1, x2, y2);
  }
  return total;
}

/** The room's name where it has one, its type otherwise (unnamed room). */
export function getRoomLabel(room: Room): string {
  return getRoomDimensions(room).name ?? "Room";
}

/** Headline measurement for the selection strip: area. */
export function formatRoomHeadline(room: Room, unit: UnitSystem): string {
  return formatArea(getRoomDimensions(room).areaCm2, unit);
}

export interface FurnitureDimensions {
  kind: "furniture";
  name: string;
  widthCm: number;
  depthCm: number;
  heightCm: number;
}

export function getFurnitureDimensions(
  piece: HomePieceOfFurniture,
): FurnitureDimensions {
  return {
    kind: "furniture",
    name: piece.getName(),
    widthCm: piece.getWidth(),
    depthCm: piece.getDepth(),
    heightCm: piece.getHeight(),
  };
}

/** The piece's name where it has one, its type otherwise (empty name). */
export function getFurnitureLabel(piece: HomePieceOfFurniture): string {
  return getFurnitureDimensions(piece).name || "Furniture";
}

/** Headline measurement for the selection strip: width × depth × height. */
export function formatFurnitureHeadline(
  piece: HomePieceOfFurniture,
  unit: UnitSystem,
): string {
  const dims = getFurnitureDimensions(piece);
  return (
    `${formatLength(dims.widthCm, unit)} × ${formatLength(dims.depthCm, unit)}` +
    ` × ${formatLength(dims.heightCm, unit)}`
  );
}

/** Euclidean distance between two arbitrary plan points, in cm (free-measure tool). */
export function measureDistanceCm(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): number {
  return Math.hypot(x2 - x1, y2 - y1);
}

export function getTotalFloorAreaM2(home: Home): number {
  const totalCm2 = home
    .getRooms()
    .reduce((sum, room) => sum + room.getArea(), 0);
  return totalCm2 / (CM_PER_METER * CM_PER_METER);
}

function formatAreaSqFt(areaCm2: number): string {
  const sqFt = areaCm2 / (CM_PER_FOOT * CM_PER_FOOT);
  return `${round1(sqFt)} sq ft`;
}

/** Total floor area formatted in the given unit system — m² or sq ft. */
export function formatTotalFloorArea(home: Home, unit: UnitSystem): string {
  const totalCm2 = home
    .getRooms()
    .reduce((sum, room) => sum + room.getArea(), 0);
  return formatArea(totalCm2, unit);
}
