/**
 * The ground height. It uses only the plot, the buildings and the terrain of
 * the garden data. Heights are in cm above the floor of the house.
 */
import type { GardenData, Point } from "./gardenData.ts";
import { isInside, nearestOnSegment, nearestSide, smoothStep } from "./geometry.ts";

export interface TerrainInput {
  /** The plot. Without a plot the ground is flat. */
  boundary: Point[];
  buildings: Point[][];
  terrain?: NonNullable<GardenData["terrain"]> | undefined;
  /** The hollows of the current stage. */
  hollows?: { line: Point[]; width: number; depth: number }[];
  /** Circles that must be level, for example below a shed. */
  level?: { x: number; y: number; radius: number }[];
  /** Raised floors outside. The ground stays below them. */
  slabs?: { outline: Point[]; top: number }[];
}

export type Height = (x: number, y: number) => number;

/** The ground is at least this far below the floor, so that both never overlap. */
export const BELOW_FLOOR = 5;
const BELOW_SLAB = 8;
/** Width of the slope around a level circle. */
const SLOPE = 160;

export function createTerrain(input: TerrainInput): Height {
  const base = naturalGround(input);
  const { hollows = [], level = [], slabs = [] } = input;
  const spots = level.map((spot) => ({ ...spot, height: base(spot.x, spot.y) }));
  return (x, y) => {
    let height = base(x, y);
    for (const hollow of hollows) {
      let distance = Infinity;
      for (let i = 1; i < hollow.line.length; i++) {
        distance = Math.min(distance, nearestOnSegment(hollow.line[i - 1]!, hollow.line[i]!, x, y).distance);
      }
      const half = hollow.width / 2;
      if (distance < half) height -= hollow.depth * Math.cos(((distance / half) * Math.PI) / 2) ** 2;
    }
    for (const spot of spots) {
      const distance = Math.hypot(x - spot.x, y - spot.y);
      height += (spot.height - height) * (1 - smoothStep(spot.radius, spot.radius + SLOPE, distance));
    }
    for (const slab of slabs) {
      if (isInside(slab.outline, x, y)) height = Math.min(height, slab.top - BELOW_SLAB);
    }
    return height;
  };
}

function naturalGround({ boundary, buildings, terrain }: TerrainInput): Height {
  const edges = terrain?.edgeAltitudes ?? [];
  const zero =
    terrain?.zeroAltitude ??
    (terrain?.houseAltitude ?? Math.max(0, ...edges.map(([, , altitude]) => altitude))) + BELOW_FLOOR / 100;
  const toHeight = (altitude: number): number => (altitude - zero) * 100;
  const house =
    terrain?.houseAltitude === undefined
      ? -BELOW_FLOOR
      : Math.min(-BELOW_FLOOR, toHeight(terrain.houseAltitude));
  if (boundary.length < 3 || edges.length === 0) return () => house;

  // Position along the boundary, so that the edge heights interpolate around it.
  const start = [0];
  boundary.forEach((a, i) => {
    const b = boundary[(i + 1) % boundary.length]!;
    start.push(start[i]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  });
  const around = start[boundary.length]!;
  const positionOf = (x: number, y: number) => {
    const near = nearestSide(boundary, x, y);
    return {
      distance: near.distance,
      position: start[near.side]! + near.at * (start[near.side + 1]! - start[near.side]!),
    };
  };
  const samples = edges
    .map(([x, y, altitude]) => [positionOf(x, y).position, toHeight(altitude)] as const)
    .sort((a, b) => a[0] - b[0]);
  const edgeHeight = (position: number): number => {
    const next = samples.findIndex(([at]) => at > position);
    const b = samples[Math.max(0, next)]!;
    const a = samples[(Math.max(0, next) + samples.length - 1) % samples.length]!;
    const length = (b[0] - a[0] + around) % around || 1;
    const t = Math.min(1, ((position - a[0] + around) % around) / length);
    return a[1] + (b[1] - a[1]) * t;
  };
  const mean = samples.reduce((sum, [, height]) => sum + height, 0) / samples.length;

  return (x, y) => {
    let houseDistance = Infinity;
    for (const building of buildings) {
      if (isInside(building, x, y)) return house;
      houseDistance = Math.min(houseDistance, nearestSide(building, x, y).distance);
    }
    const { distance, position } = positionOf(x, y);
    const edge = edgeHeight(position);
    if (!isInside(boundary, x, y)) return edge + (mean - edge) * smoothStep(0, 6000, distance);
    if (houseDistance === Infinity) return edge;
    return edge + ((house - edge) * distance) / (houseDistance + distance || 1);
  };
}
