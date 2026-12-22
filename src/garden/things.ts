/** The things of a garden that have a name, and what a tap on the picture hits. */
import { isInStage, resolveByStage, type Point } from "./gardenData.ts";
import { centreOf, isInside } from "./geometry.ts";
import type { FullPlant } from "./plants.ts";
import { GROUND_FLOOR, type Site, type StageSite } from "./site.ts";

export interface Thing {
  name: string;
  info: string;
  /** Where the name stands, on the plan in cm. */
  at: Point;
  /** Height of the name above the floor, in cm. */
  height: number;
  /** False for things that a tap explains, but that show no name. */
  label: boolean;
  /** A thing that stands. */
  box?: { x: number; y: number; angle: number; width: number; depth: number; bottom: number; top: number };
  /** A thing on the ground. */
  outline?: Point[];
  /** A bed. A tap on it explains it, but does not walk into it. */
  bed?: boolean;
}

export function thingsOf(site: Site, stage: StageSite, plants: Map<string, FullPlant>): Thing[] {
  const { plan, data } = site;
  const things: Thing[] = [];
  const infoOf = (id: string): string => resolveByStage(data?.objects?.[id]?.info, stage.stage) ?? "";

  for (const room of plan.rooms) {
    const ground = stage.grounds.get(room.id)!;
    const info = infoOf(room.id);
    if (!room.name || ground.kind === "none" || (!info && ground.kind !== "bed")) continue;
    const at = centreOf(room.points);
    things.push({
      name: room.name,
      info,
      at,
      height: stage.groundAt(...at) + (ground.kind === "bed" ? 90 : 50),
      label: true,
      outline: room.points,
      bed: ground.kind === "bed",
    });
  }

  for (const piece of plan.pieces) {
    const look = stage.looks.get(piece.id)!;
    const info = infoOf(piece.id);
    const outdoors = piece.levelElevation <= GROUND_FLOOR && stage.isOutdoors(piece.x, piece.y);
    if (!piece.name || look.kind === "hidden" || (!info && (!outdoors || piece.isDoorOrWindow))) continue;
    // Flat sheets on the ground are marks in the plan.
    if (look.kind === "model" && piece.height <= 2) continue;
    let { width, depth, height } = piece;
    if (look.kind === "garden") [width, depth] = [look.width, look.depth];
    if (look.kind === "plant") {
      const plant = plants.get(look.species) ?? plants.get("tree")!;
      height *= look.scale;
      // A tap on the trunk or on the inner crown.
      width = depth = Math.max(40, piece.width * look.scale * 0.8, plant.form === "tree" ? 60 : 0);
    }
    const onGround = outdoors && piece.elevation < 5;
    const bottom = piece.levelElevation + (onGround ? stage.groundAt(piece.x, piece.y) : piece.elevation);
    things.push({
      name: piece.name,
      info,
      at: [piece.x, piece.y],
      height: bottom + height + 25,
      // Without garden data, all things outdoors have a name.
      label: outdoors && (!data || data.objects?.[piece.id] !== undefined || look.kind === "plant"),
      box: { x: piece.x, y: piece.y, angle: piece.angle, width, depth, bottom, top: bottom + height },
    });
  }

  for (const fence of data?.fences ?? []) {
    if (!fence.name || !isInStage(fence, stage.stage)) continue;
    const line = fence.lines.reduce((a, b) => (a.length > b.length ? a : b), []);
    const at = line[Math.floor(line.length / 2)];
    if (!at) continue;
    things.push({ name: fence.name, info: fence.info ?? "", at, height: stage.groundAt(...at) + 150, label: true });
  }
  for (const hollow of data?.terrain?.hollows ?? []) {
    const at = hollow.line[Math.floor(hollow.line.length / 2)];
    if (!hollow.name || !at || !isInStage(hollow, stage.stage)) continue;
    things.push({ name: hollow.name, info: hollow.info ?? "", at, height: stage.groundAt(...at) + 50, label: true });
  }
  return things;
}

export interface Ray {
  /** x (plan x), height, z (plan y). In cm. */
  origin: readonly [number, number, number];
  direction: readonly [number, number, number];
}

export interface Hit {
  thing: Thing | null;
  /** The tapped place on the ground. */
  ground: Point | null;
}

const REACH = 9000;

/** `blocks` says where a house wall ends the view. */
export function hitThing(
  things: readonly Thing[],
  ray: Ray,
  world: { groundAt(x: number, y: number): number; blocks(x: number, y: number): boolean },
): Hit {
  const length = Math.hypot(...ray.direction);
  const direction = ray.direction.map((v) => v / length) as [number, number, number];
  const [dx, dy, dz] = direction;
  const [ox, oy, oz] = ray.origin;

  let ground: Point | null = null;
  let limit = REACH;
  for (let t = 30; t < REACH; t += 6 + t * 0.004) {
    const [x, height, y] = [ox + dx * t, oy + dy * t, oz + dz * t];
    if (height < world.groundAt(x, y) + 1) {
      ground = [x, y];
      limit = t + 30;
      break;
    }
    if (height < 360 && world.blocks(x, y)) {
      limit = t + 30;
      break;
    }
  }

  let best: Thing | null = null;
  for (const thing of things) {
    if (!thing.box) continue;
    const t = entry(thing.box, ray.origin, direction);
    if (t !== null && t < limit) [best, limit] = [thing, t];
  }
  if (best) return { thing: best, ground: null };
  const at = ground;
  const area = at ? things.filter((thing) => thing.outline && isInside(thing.outline, ...at)).at(-1) : undefined;
  return { thing: area ?? null, ground };
}

/** The distance along a ray to where it enters a box, or null. */
function entry(
  box: NonNullable<Thing["box"]>,
  [ox, oy, oz]: Ray["origin"],
  [dx, dy, dz]: [number, number, number],
): number | null {
  const cos = Math.cos(box.angle);
  const sin = Math.sin(box.angle);
  const [px, pz] = [ox - box.x, oz - box.y];
  const slabs = [
    [px * cos + pz * sin, dx * cos + dz * sin, -box.width / 2, box.width / 2],
    [pz * cos - px * sin, dz * cos - dx * sin, -box.depth / 2, box.depth / 2],
    [oy, dy, box.bottom, box.top],
  ] as const;
  let near = 0;
  let far = Infinity;
  for (const [origin, step, low, high] of slabs) {
    if (Math.abs(step) < 1e-9) {
      if (origin < low || origin > high) return null;
      continue;
    }
    const a = (low - origin) / step;
    const b = (high - origin) / step;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return near <= far ? near : null;
}

export interface Label {
  name: string;
  /** Screen position in pixels. */
  x: number;
  y: number;
  /** From the visitor, in cm. */
  distance: number;
}

/** The labels to show: near ones first, each name once, without overlap. */
export function placeLabels<T extends Label>(labels: readonly T[], reach: number): T[] {
  const shown: T[] = [];
  const names = new Set<string>();
  for (const label of [...labels].sort((a, b) => a.distance - b.distance)) {
    if (label.distance > reach || names.has(label.name)) continue;
    if (shown.some((other) => Math.abs(other.x - label.x) < 120 && Math.abs(other.y - label.y) < 30)) continue;
    names.add(label.name);
    shown.push(label);
  }
  return shown;
}
