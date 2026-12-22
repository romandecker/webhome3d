/** What the visitor meets in one stage: obstacles, named things, lawn and lit rooms. */
import { createObstacles, type Obstacles } from "./collision.ts";
import { isInStage, type Point } from "./gardenData.ts";
import { boundsOf, centreOf, isInside } from "./geometry.ts";
import { plantsOf } from "./plants.ts";
import { BUILDING_WALL_HEIGHT, GROUND_FLOOR, type Site, type StageSite } from "./site.ts";
import { thingsOf, type Thing } from "./things.ts";

export interface StageWorld {
  obstacles: Obstacles;
  things: Thing[];
  /** True where a house wall ends the view. */
  blocks(x: number, y: number): boolean;
  isLawn(x: number, y: number): boolean;
  /** Where the robot mower starts, or null without a mower in this stage. */
  mowerStart: Point | null;
  /** The middle of the largest rooms in the house. */
  rooms: Point[];
}

export function stageWorld(site: Site, stage: StageSite): StageWorld {
  const { plan, data } = site;
  const plants = plantsOf(data);
  const shrubBeds = plan.rooms.flatMap((room) => {
    const ground = stage.grounds.get(room.id)!;
    const woody =
      ground.kind === "bed" && Object.keys(ground.planting).some((name) => plants.get(name)?.form === "shrub");
    return woody ? [room.points] : [];
  });
  const obstacles = createObstacles({
    walls: plan.walls,
    pieces: plan.pieces,
    looks: stage.looks,
    fences: (data?.fences ?? []).filter((fence) => isInStage(fence, stage.stage)),
    outlines: shrubBeds,
  });
  const houseWalls = createObstacles({
    walls: plan.walls.filter((wall) => wall.height >= BUILDING_WALL_HEIGHT),
    pieces: plan.pieces,
    looks: new Map(),
    fences: [],
    outlines: [],
  });

  const covered = plan.rooms.filter((room) => {
    const ground = stage.grounds.get(room.id)!;
    return ground.kind !== "none" && !(ground.kind === "paint" && ground.paint === "lawn");
  });
  const isLawn = (x: number, y: number): boolean =>
    isInside(site.boundary, x, y) &&
    stage.isOutdoors(x, y) &&
    obstacles.isFree(x, y) &&
    !covered.some((room) => isInside(room.points, x, y));

  const station = plan.pieces.find((piece) => {
    const look = stage.looks.get(piece.id)!;
    return look.kind === "garden" && look.type === "mowerStation";
  });

  const size = (outline: Point[]): number => {
    const { minX, minY, maxX, maxY } = boundsOf(outline);
    return (maxX - minX) * (maxY - minY);
  };
  const rooms = plan.rooms
    .filter((room) => room.elevation <= GROUND_FLOOR && stage.grounds.get(room.id)!.kind === "indoor")
    .sort((a, b) => size(b.points) - size(a.points))
    .map((room) => centreOf(room.points));

  return {
    obstacles,
    things: thingsOf(site, stage, plants),
    blocks: (x, y) => !houseWalls.isFree(x, y),
    isLawn,
    mowerStart: station ? startOnLawn([station.x, station.y], isLawn) : null,
    rooms,
  };
}

/** The nearest place on the lawn around the station. */
function startOnLawn([x, y]: Point, isLawn: (x: number, y: number) => boolean): Point | null {
  for (let radius = 80; radius <= 600; radius += 40) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const spot: Point = [x + radius * Math.cos(a), y + radius * Math.sin(a)];
      if (isLawn(...spot)) return spot;
    }
  }
  return null;
}
