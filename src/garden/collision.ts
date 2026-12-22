/**
 * What stops the visitor: walls, fences and large objects of one stage. Doors
 * let the visitor through. All lengths are in cm of the plan.
 */
import type { Fence, Point } from "./gardenData.ts";
import { isInside, nearestOnSegment } from "./geometry.ts";
import type { Look } from "./objectLook.ts";
import type { PlanPiece, PlanWall } from "./planModel.ts";
import { GROUND_FLOOR, MARKING_WALL_HEIGHT } from "./site.ts";

export interface CollisionInput {
  walls: PlanWall[];
  pieces: PlanPiece[];
  looks: Map<string, Look>;
  /** The fences of the stage. */
  fences: Fence[];
  /** Outlines of beds with shrubs. */
  outlines: Point[][];
}

export interface Obstacles {
  isFree(x: number, y: number): boolean;
  /** The place after a step towards `to`. It slides along an obstacle. */
  move(from: Point, to: Point): Point;
  /** The place itself, or a free place near it. */
  nearestFree(x: number, y: number): Point;
}

/** Room that the body needs beside a wall face. */
const BODY = 12;
/** Room beside each door post in an opening. */
const DOOR_GAP = 10;
/** Longest single step, so that a slow frame cannot jump over a wall. */
const STEP = 8;
/** Furniture lower than this is stepped over. */
const LOW = 40;
/** A sill higher than this makes a window, not a door. */
const SILL = 15;
/** Openings that look like doors in the plan, but stay shut. */
const SHUT = /garage|sectional|fixed ?window|fixedwindow|fixverglas/i;

interface Capsule {
  a: Point;
  b: Point;
  radius: number;
}

export function createObstacles(input: CollisionInput): Obstacles {
  const capsules: Capsule[] = [];
  const solids: Point[][] = [];
  const add = (a: Point, b: Point, radius: number): void => void capsules.push({ a, b, radius });
  const around = (outline: Point[], radius: number): void =>
    outline.forEach((a, i) => add(a, outline[(i + 1) % outline.length]!, radius));
  const solid = (outline: Point[]): void => {
    solids.push(outline);
    around(outline, BODY);
  };

  const doors = input.pieces.filter(
    (piece) =>
      piece.isDoorOrWindow && piece.elevation < SILL && !SHUT.test(`${piece.name} ${piece.catalogId ?? ""}`),
  );
  for (const wall of input.walls) {
    if (wall.elevation > GROUND_FLOOR || wall.height <= MARKING_WALL_HEIGHT) continue;
    const radius = wall.thickness / 2 + BODY;
    const openings = doors.flatMap((door): [number, number][] => {
      if (Math.abs(door.levelElevation - wall.elevation) > GROUND_FLOOR) return [];
      const near = nearestOnSegment(wall.start, wall.end, door.x, door.y);
      if (near.distance > wall.thickness / 2 + door.depth / 2) return [];
      // The round end of the wall reaches into the opening. So cut more.
      const half = door.width / 2 + radius - DOOR_GAP;
      const length = Math.hypot(wall.end[0] - wall.start[0], wall.end[1] - wall.start[1]) || 1;
      return [[near.at - half / length, near.at + half / length]];
    });
    for (const [from, to] of without([0, 1], openings)) add(lerp(wall.start, wall.end, from), lerp(wall.start, wall.end, to), radius);
  }

  for (const fence of input.fences) {
    for (const line of fence.lines) {
      for (let i = 0; i + 1 < line.length; i++) {
        const [a, b] = [line[i]!, line[i + 1]!];
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const gates = (fence.gates ?? []).flatMap((gate): [number, number][] => {
          const from = nearestOnSegment(a, b, ...gate.from);
          const to = nearestOnSegment(a, b, ...gate.to);
          if (from.distance > 10 || to.distance > 10) return [];
          const extra = (BODY + 3 - DOOR_GAP) / length;
          return [[Math.min(from.at, to.at) - extra, Math.max(from.at, to.at) + extra]];
        });
        for (const [from, to] of without([0, 1], gates)) add(lerp(a, b, from), lerp(a, b, to), BODY + 3);
      }
    }
  }

  for (const outline of input.outlines) around(outline, 10);

  for (const piece of input.pieces) {
    const look = input.looks.get(piece.id);
    if (!look || piece.isDoorOrWindow || piece.levelElevation > GROUND_FLOOR) continue;
    const at: Point = [piece.x, piece.y];
    const circle = (radius: number): void => add(at, at, radius);
    if (look.kind === "garden") {
      if (look.type === "sandbox" || look.type === "cover") continue;
      if (look.type === "trampoline") circle(look.width / 2 + BODY);
      else if (look.type === "clothesDryer") circle(25);
      else if (look.type === "mowerStation") circle(50);
      else solid(rectangle(piece, look.width, look.depth));
    } else if (look.kind === "plant") {
      // Trunk of a tree, or the middle of a large shrub.
      const size = Math.min(piece.width, piece.depth) * look.scale;
      if (size > 80) circle(Math.min(28, size / 4));
    } else if (look.kind === "model") {
      const large = Math.max(piece.width, piece.depth) >= 60 && Math.min(piece.width, piece.depth) >= 30;
      if (large && piece.height >= LOW && piece.elevation < LOW) solid(rectangle(piece, piece.width, piece.depth));
    }
  }

  const isFree = (x: number, y: number): boolean =>
    !capsules.some(({ a, b, radius }) => nearestOnSegment(a, b, x, y).distance < radius) &&
    !solids.some((outline) => isInside(outline, x, y));

  return {
    isFree,
    move(from, to) {
      const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / STEP));
      const [dx, dy] = [(to[0] - from[0]) / steps, (to[1] - from[1]) / steps];
      let [x, y] = from;
      let free = isFree(x, y);
      for (let i = 0; i < steps; i++) {
        // A visitor inside an obstacle moves freely, so that nobody is stuck.
        if (!free || isFree(x + dx, y + dy)) [x, y] = [x + dx, y + dy];
        else if (dx !== 0 && isFree(x + dx, y)) x += dx;
        else if (dy !== 0 && isFree(x, y + dy)) y += dy;
        else break;
        free ||= isFree(x, y);
      }
      return [x, y];
    },
    nearestFree(x, y) {
      for (let radius = 0; radius <= 300; radius += 10) {
        const count = radius === 0 ? 1 : 24;
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2;
          const spot: Point = [x + radius * Math.cos(a), y + radius * Math.sin(a)];
          if (isFree(...spot)) return spot;
        }
      }
      return [x, y];
    },
  };
}

function lerp(a: Point, b: Point, t: number): Point {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** The parts of a range that no cut covers. */
function without(range: [number, number], cuts: [number, number][]): [number, number][] {
  let parts = [range];
  for (const [from, to] of cuts) {
    parts = parts.flatMap(([start, end]): [number, number][] => {
      if (to <= start || from >= end) return [[start, end]];
      const rest: [number, number][] = [];
      if (from > start) rest.push([start, from]);
      if (to < end) rest.push([to, end]);
      return rest;
    });
  }
  return parts;
}

/** The corners of a box with the angle of the piece. */
export function rectangle(piece: { x: number; y: number; angle: number }, width: number, depth: number): Point[] {
  const cos = Math.cos(piece.angle);
  const sin = Math.sin(piece.angle);
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]): Point => {
    const [x, y] = [(sx! * width) / 2, (sy! * depth) / 2];
    return [piece.x + x * cos - y * sin, piece.y + x * sin + y * cos];
  });
}
