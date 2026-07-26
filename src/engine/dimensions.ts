import type {
  Home,
  HomePieceOfFurniture,
  Room,
  Wall,
} from "sweethome3dts/SweetHome3D";

/** SweetHome3D stores every length in centimeters internally. */
const CM_PER_METER = 100;

export function formatLengthCm(lengthCm: number): string {
  return `${round1(lengthCm)} cm`;
}

export function formatAreaM2(areaCm2: number): string {
  return `${round1(cm2ToM2(areaCm2))} m²`;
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
