/**
 * Garden data as a property of the plan, see docs/adr/0014. The engine keeps
 * the property when it loads and saves a plan.
 *
 * This module must not import three.js.
 */
import type {
  Home,
  HomeFurnitureGroup,
  HomePieceOfFurniture,
} from "sweethome3dts/SweetHome3D";
import {
  parseGardenData,
  type GardenData,
  type ParseResult,
  type PlanObjectKind,
} from "./gardenData.ts";
import type { PlanObjects } from "./gardenTransfer.ts";

export const GARDEN_DATA_PROPERTY = "webhome3d.gardenData";

/** The garden data of the plan with its problems, or null if there is none. */
export function readGardenData(home: Home): ParseResult | null {
  const text = home.getProperty(GARDEN_DATA_PROPERTY);
  return text === null ? null : parseGardenData(text, indexPlan(home));
}

export function writeGardenData(home: Home, data: GardenData | null): void {
  home.setProperty(GARDEN_DATA_PROPERTY, data === null ? null : JSON.stringify(data));
}

export function indexPlan(home: Home): Map<string, PlanObjectKind> {
  const plan = new Map<string, PlanObjectKind>();
  const addFurniture = (pieces: HomePieceOfFurniture[]): void => {
    for (const piece of pieces) {
      plan.set(piece.getId(), "furniture");
      // Not instanceof, so that this module does not load the engine.
      if ("getFurniture" in piece) addFurniture((piece as HomeFurnitureGroup).getFurniture());
    }
  };
  for (const wall of home.getWalls()) plan.set(wall.getId(), "wall");
  for (const room of home.getRooms()) plan.set(room.getId(), "room");
  addFurniture(home.getFurniture());
  return plan;
}

/** The objects for the start file of an export. Groups count as their parts. */
export function listPlanObjects(home: Home): PlanObjects {
  const leaves = (pieces: HomePieceOfFurniture[]): HomePieceOfFurniture[] =>
    pieces.flatMap((piece) =>
      "getFurniture" in piece ? leaves((piece as HomeFurnitureGroup).getFurniture()) : [piece],
    );
  return {
    rooms: home.getRooms().map((room) => ({ id: room.getId(), name: room.getName() ?? "" })),
    furniture: leaves(home.getFurniture()).map((piece) => ({ id: piece.getId(), name: piece.getName() ?? "" })),
    walls: home.getWalls().map((wall) => ({
      id: wall.getId(),
      from: [Math.round(wall.getXStart()), Math.round(wall.getYStart())],
      to: [Math.round(wall.getXEnd()), Math.round(wall.getYEnd())],
    })),
  };
}
