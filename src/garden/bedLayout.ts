/** Where the plants of a bed stand. It depends only on the outline, the mix and the bed ID. */
import type { Point } from "./gardenData.ts";
import { boundsOf, hashText, isInside, seededRandom } from "./geometry.ts";
import type { FullPlant } from "./plants.ts";

export interface Bed {
  outline: Point[];
  planting: Record<string, number>;
  underplanting: Record<string, number>;
  density: number;
  seed: string;
}

export interface PlantSpot {
  plant: string;
  x: number;
  y: number;
  /** Radians around the vertical axis. */
  rotation: number;
  scale: number;
}

/** Equal plants within this distance form a group. */
const GROUP = 95;

export function layoutBed(bed: Bed, plants: ReadonlyMap<string, FullPlant>): PlantSpot[] {
  const random = seededRandom(hashText(bed.seed));
  const { minX, minY, maxX, maxY } = boundsOf(bed.outline);
  const fits = (x: number, y: number, radius: number): boolean =>
    [0, 1, 2, 3, 4, 5].every((i) =>
      isInside(bed.outline, x + Math.cos(i * 1.047) * radius, y + Math.sin(i * 1.047) * radius),
    );
  const spots: PlantSpot[] = [];
  // The underplanting grows below the main planting, so each layer has its own places.
  for (const mix of [bed.planting, bed.underplanting]) {
    const taken: { x: number; y: number; radius: number; plant: string }[] = [];
    // Each name once for each unit of weight, to draw with the right odds.
    const pool = Object.entries(mix)
      .filter(([name]) => plants.has(name))
      .flatMap(([name, weight]) => Array<string>(Math.max(0, Math.round(weight))).fill(name));
    if (pool.length === 0) continue;
    const tries = Math.min(9000, ((maxX - minX) * (maxY - minY)) / 60);
    for (let i = 0; i < tries; i++) {
      const x = minX + random() * (maxX - minX);
      const y = minY + random() * (maxY - minY);
      let near: string | undefined;
      let nearest = GROUP;
      for (const other of taken) {
        const distance = Math.hypot(other.x - x, other.y - y);
        if (distance < nearest) [near, nearest] = [other.plant, distance];
      }
      const group = near !== undefined && random() < 0.72 && pool.includes(near);
      const name = group ? near! : pool[Math.floor(random() * pool.length)]!;
      const plant = plants.get(name)!;
      const shrub = plant.form === "shrub";
      const radius = ((plant.width / 2) * (shrub ? 0.8 : 0.92)) / (bed.density || 1);
      if (!fits(x, y, radius * (shrub ? 0.5 : 0.75))) continue;
      if (taken.some((other) => Math.hypot(other.x - x, other.y - y) < (radius + other.radius) * 0.92)) continue;
      taken.push({ x, y, radius, plant: name });
      spots.push({ plant: name, x, y, rotation: random() * Math.PI * 2, scale: 0.85 + 0.3 * random() });
    }
  }
  return spots;
}
