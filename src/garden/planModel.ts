/** Plain data of the plan, so that the garden code does not depend on the engine. */
import {
  HomeDoorOrWindow,
  HomeFurnitureGroup,
  type Home,
  type HomePieceOfFurniture,
  type Level,
} from "sweethome3dts/SweetHome3D";
import type { Point } from "./gardenData.ts";
import type { LookPiece } from "./objectLook.ts";
import type { GroundRoom } from "./roomGround.ts";

export interface PlanRoom extends GroundRoom {
  id: string;
  points: Point[];
  /** Cm above the ground floor. */
  elevation: number;
}

export interface PlanWall {
  id: string;
  start: Point;
  end: Point;
  thickness: number;
  height: number;
  elevation: number;
}

export interface PlanPiece extends LookPiece {
  x: number;
  y: number;
  /** Radians, clockwise on the plan. */
  angle: number;
  height: number;
  /** Cm above the floor of its level. */
  elevation: number;
  levelElevation: number;
}

export interface PlanModel {
  rooms: PlanRoom[];
  walls: PlanWall[];
  pieces: PlanPiece[];
  /** Radians, clockwise from the top of the plan. */
  northDirection: number;
}

export function isShown(level: Level | null): boolean {
  return level === null || level.isViewable();
}

export function flatten(furniture: HomePieceOfFurniture[]): HomePieceOfFurniture[] {
  return furniture.flatMap((piece) =>
    piece instanceof HomeFurnitureGroup ? flatten(piece.getFurniture()) : [piece],
  );
}

export function readPlanModel(home: Home): PlanModel {
  const elevationOf = (level: Level | null): number => level?.getElevation() ?? 0;
  return {
    rooms: home
      .getRooms()
      .filter((room) => isShown(room.getLevel()))
      .map((room) => ({
        id: room.getId(),
        name: room.getName() ?? "",
        points: room.getPoints().map(([x, y]): Point => [x, y]),
        textureName: room.getFloorTexture()?.getName() ?? null,
        floorColor: room.getFloorColor(),
        floorVisible: room.isFloorVisible(),
        elevation: elevationOf(room.getLevel()),
      })),
    walls: home
      .getWalls()
      .filter((wall) => isShown(wall.getLevel()))
      .map((wall) => ({
        id: wall.getId(),
        start: [wall.getXStart(), wall.getYStart()],
        end: [wall.getXEnd(), wall.getYEnd()],
        thickness: wall.getThickness(),
        height: wall.getHeight() ?? home.getWallHeight(),
        elevation: elevationOf(wall.getLevel()),
      })),
    pieces: flatten(home.getFurniture())
      .filter((piece) => piece.isVisible() && isShown(piece.getLevel()))
      .map((piece) => ({
        id: piece.getId(),
        name: piece.getName() ?? "",
        catalogId: piece.getCatalogId(),
        x: piece.getX(),
        y: piece.getY(),
        angle: piece.getAngle(),
        width: piece.getWidth(),
        depth: piece.getDepth(),
        height: piece.getHeight(),
        elevation: piece.getElevation(),
        levelElevation: elevationOf(piece.getLevel()),
        isDoorOrWindow: piece instanceof HomeDoorOrWindow,
      })),
    northDirection: home.getCompass().getNorthDirection(),
  };
}
