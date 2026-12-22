/**
 * What the plan and the garden data mean together: the plot, the buildings and,
 * for each stage, the ground, the look of each object and the terrain.
 */
import { isInStage, type GardenData, type Point } from "./gardenData.ts";
import { boundsOf, centreOf, distanceToOutline, isInside } from "./geometry.ts";
import { lookOf, type Look } from "./objectLook.ts";
import { buildingOutlines } from "./outline.ts";
import type { PlanModel, PlanRoom, PlanWall } from "./planModel.ts";
import { groundOf, type Ground } from "./roomGround.ts";
import { createTerrain, type Height, type TerrainInput } from "./terrain.ts";

/** Lower walls mark lines in the plan, for example the plot boundary. */
export const MARKING_WALL_HEIGHT = 20;
/** Lower walls are not walls of a building. */
export const BUILDING_WALL_HEIGHT = 150;
/** Space around the plan if the garden data has no plot. */
const PLOT_MARGIN = 500;
/** Furniture below this height above the floor stands on the ground. */
const ON_GROUND = 5;
/** A piece that reaches this close to the top of the walls can be a roof. In cm. */
const ROOF_REACH = 50;
/** Levels up to this elevation are the ground floor. */
export const GROUND_FLOOR = 10;

export interface Roof {
  outline: Point[];
  /** Underside of the ceiling, and top of the roof. Cm above the ground floor. */
  wallTop: number;
  top: number;
  /** Facade colour, or null for walls with their own colours. */
  color: string | null;
  walls: string[];
}

export interface Site {
  plan: PlanModel;
  data: GardenData | null;
  /** The plot outline. Estimated from the plan if the data has none. */
  boundary: Point[];
  buildings: Point[][];
  roofs: Roof[];
}

export interface StageSite {
  stage: string;
  grounds: Map<string, Ground>;
  looks: Map<string, Look>;
  terrain: Height;
  /** The height to stand on, in cm above the ground floor. */
  groundAt: Height;
  slabs: { room: PlanRoom; ground: Extract<Ground, { kind: "slab" }> }[];
  isOutdoors(x: number, y: number): boolean;
}

export function createSite(plan: PlanModel, data: GardenData | null): Site {
  const roofs = roofsOf(plan, data);
  const tall = plan.walls.filter((wall) => wall.height >= BUILDING_WALL_HEIGHT && wall.elevation <= GROUND_FLOOR);
  const buildings = [...roofs.map((roof) => roof.outline), ...buildingOutlines(tall)];
  return { plan, data, boundary: boundaryOf(plan, data), buildings, roofs };
}

function boundaryOf(plan: PlanModel, data: GardenData | null): Point[] {
  const own = data?.site?.boundary;
  if (own && own.length >= 3) return own;
  const points: Point[] = [
    ...plan.walls.flatMap((wall) => [wall.start, wall.end]),
    ...plan.rooms.flatMap((room) => room.points),
    ...plan.pieces.map((piece): Point => [piece.x, piece.y]),
  ];
  const { minX, minY, maxX, maxY } = points.length > 0 ? boundsOf(points) : { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  const left = minX - PLOT_MARGIN;
  const top = minY - PLOT_MARGIN;
  const right = maxX + PLOT_MARGIN;
  const bottom = maxY + PLOT_MARGIN;
  return [[left, top], [right, top], [right, bottom], [left, bottom]];
}

/**
 * The roofs of the garden data. Without any, a flat roof on each building that
 * has no roof in the plan.
 */
function roofsOf(plan: PlanModel, data: GardenData | null): Roof[] {
  const colorOf = (walls: string[]): string | null =>
    data?.house?.facades?.find((facade) => facade.walls.some((id) => walls.includes(id)))?.color ?? null;
  const roofOf = (walls: PlanWall[], outline: Point[], top: number | null): Roof => {
    const tops = walls.map((wall) => wall.elevation + wall.height);
    // Single higher walls must not open a gap below the ceiling.
    const full = tops.filter((height) => height >= Math.max(...tops) * 0.8);
    const wallTop = Math.min(...full);
    const ids = walls.map((wall) => wall.id);
    return { outline, wallTop, top: top ?? Math.max(...tops) + 30, color: colorOf(ids), walls: ids };
  };

  const fromData = (data?.house?.roofs ?? []).flatMap((roof) => {
    const walls = plan.walls.filter((wall) => roof.walls.includes(wall.id));
    return buildingOutlines(walls).map((outline) => roofOf(walls, outline, roof.height));
  });
  if (fromData.length > 0) return fromData;

  // One roof for each building on each level, unless a higher level covers it.
  const tall = plan.walls.filter((wall) => wall.height >= BUILDING_WALL_HEIGHT);
  const levels = [...new Set(tall.map((wall) => wall.elevation))].sort((a, b) => b - a);
  const roofs: Roof[] = [];
  const covered: Point[][] = [];
  for (const level of levels) {
    const onLevel = tall.filter((wall) => wall.elevation === level);
    for (const outline of buildingOutlines(onLevel)) {
      const [x, y] = centreOf(outline);
      if (covered.some((above) => isInside(above, x, y))) continue;
      const walls = onLevel.filter((wall) => distanceToOutline(outline, ...wall.start) <= wall.thickness);
      if (walls.length === 0) continue;
      covered.push(outline);
      const roof = roofOf(walls, outline, null);
      if (!hasOwnRoof(plan, outline, level, roof.wallTop)) roofs.push(roof);
    }
  }
  return roofs;
}

/** True if furniture up at the top of the walls covers most of the building, for example a pitched roof. */
function hasOwnRoof(plan: PlanModel, outline: Point[], floor: number, wallTop: number): boolean {
  const above = plan.pieces.filter((piece) => {
    const bottom = piece.levelElevation + piece.elevation;
    return bottom >= floor && bottom + piece.height >= wallTop - ROOF_REACH;
  });
  const footprints = above.map((piece): Point[] => {
    const cos = Math.cos(piece.angle);
    const sin = Math.sin(piece.angle);
    return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([across, along]) => {
      const dx = (across! * piece.width) / 2;
      const dy = (along! * piece.depth) / 2;
      return [piece.x + dx * cos - dy * sin, piece.y + dx * sin + dy * cos];
    });
  });
  return shareInside(outline, footprints) > 0.5;
}

/** The share of an outline that lies inside the buildings, from a grid of samples. */
function shareInside(outline: readonly Point[], buildings: Point[][]): number {
  const { minX, minY, maxX, maxY } = boundsOf(outline);
  const steps = 24;
  let samples = 0;
  let inside = 0;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < steps; j++) {
      const x = minX + ((maxX - minX) * (i + 0.5)) / steps;
      const y = minY + ((maxY - minY) * (j + 0.5)) / steps;
      if (!isInside(outline, x, y)) continue;
      samples++;
      if (buildings.some((building) => isInside(building, x, y))) inside++;
    }
  }
  return samples > 0 ? inside / samples : 0;
}

export function stageSite(site: Site, stage: string): StageSite {
  const { plan, data, buildings, boundary } = site;
  const isOutdoors = (x: number, y: number): boolean => !buildings.some((outline) => isInside(outline, x, y));

  const grounds = new Map<string, Ground>();
  for (const room of plan.rooms) {
    const indoor = room.elevation > GROUND_FLOOR || shareInside(room.points, buildings) > 0.5;
    const atHouse = room.points.some(([x, y]) => buildings.some((outline) => distanceToOutline(outline, x, y) <= 40));
    grounds.set(room.id, groundOf(room, data?.objects?.[room.id], stage, { indoor, atHouse }));
  }

  const looks = new Map<string, Look>();
  for (const piece of plan.pieces) {
    const outdoor = piece.levelElevation <= GROUND_FLOOR && isOutdoors(piece.x, piece.y);
    looks.set(piece.id, lookOf(piece, data, stage, outdoor));
  }

  const slabs = plan.rooms.flatMap((room) => {
    const ground = grounds.get(room.id)!;
    return ground.kind === "slab" ? [{ room, ground }] : [];
  });
  const floors = plan.rooms.filter((room) => grounds.get(room.id)!.kind === "floor");

  const level = plan.pieces.flatMap((piece) => {
    const look = looks.get(piece.id)!;
    const flat = look.kind === "garden" && ["shed", "sandbox", "trampoline", "raisedBed"].includes(look.type);
    if (!flat) return [];
    const radius = look.type === "trampoline" ? look.width / 2 : Math.hypot(look.width, look.depth) / 2;
    return [{ x: piece.x, y: piece.y, radius }];
  });

  const input: TerrainInput = {
    boundary,
    buildings,
    terrain: data?.terrain,
    hollows: (data?.terrain?.hollows ?? []).filter((hollow) => isInStage(hollow, stage)),
    level,
    slabs: [
      ...slabs.map(({ room, ground }) => ({ outline: room.points, top: ground.top })),
      ...floors.map((room) => ({ outline: room.points, top: 0 })),
    ],
  };
  const terrain = createTerrain(input);
  const groundAt: Height = (x, y) => {
    if (!isOutdoors(x, y)) return 0;
    const slab = slabs.find(({ room }) => isInside(room.points, x, y));
    if (slab) return slab.ground.top;
    return floors.some((room) => isInside(room.points, x, y)) ? 0 : terrain(x, y);
  };

  return { stage, grounds, looks, terrain, groundAt, slabs, isOutdoors };
}

/** True if a piece stands on the ground outdoors, so that it follows the terrain. */
export function standsOnGround(site: StageSite, piece: PlanModel["pieces"][number]): boolean {
  return (
    !piece.isDoorOrWindow &&
    piece.levelElevation <= GROUND_FLOOR &&
    piece.elevation < ON_GROUND &&
    site.isOutdoors(piece.x, piece.y)
  );
}
