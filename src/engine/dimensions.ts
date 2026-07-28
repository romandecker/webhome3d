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
}

export function getRoomDimensions(room: Room): RoomDimensions {
  return {
    kind: "room",
    name: room.getName(),
    areaCm2: room.getArea(),
  };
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
