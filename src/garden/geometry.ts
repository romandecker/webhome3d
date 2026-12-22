/** Polygon maths in the plan plane. Units are plan units (cm). */
import type { Point } from "./gardenData.ts";

export function isInside(outline: readonly Point[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, yi] = outline[i]!;
    const [xj, yj] = outline[j]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Distance from a point to a segment, and the position of the nearest point, 0 to 1. */
export function nearestOnSegment(a: Point, b: Point, x: number, y: number): { distance: number; at: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const at = Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return { distance: Math.hypot(x - a[0] - at * dx, y - a[1] - at * dy), at };
}

/** The nearest side of a closed outline. Side `i` starts at point `i`. */
export function nearestSide(
  outline: readonly Point[],
  x: number,
  y: number,
): { distance: number; side: number; at: number } {
  let best = { distance: Infinity, side: 0, at: 0 };
  outline.forEach((a, side) => {
    const near = nearestOnSegment(a, outline[(side + 1) % outline.length]!, x, y);
    if (near.distance < best.distance) best = { ...near, side };
  });
  return best;
}

/** Positive if the outline runs clockwise on screen, with y down. */
export function signedArea(outline: readonly Point[]): number {
  let sum = 0;
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length]!;
    sum += p[0] * q[1] - q[0] * p[1];
  });
  return sum / 2;
}

export function boundsOf(points: readonly Point[]): { minX: number; minY: number; maxX: number; maxY: number } {
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const [x, y] of points) {
    bounds.minX = Math.min(bounds.minX, x);
    bounds.minY = Math.min(bounds.minY, y);
    bounds.maxX = Math.max(bounds.maxX, x);
    bounds.maxY = Math.max(bounds.maxY, y);
  }
  return bounds;
}

/** The area centre of an outline, or the mean of its points if it has no area. */
export function centreOf(outline: readonly Point[]): Point {
  let area = 0;
  let x = 0;
  let y = 0;
  outline.forEach((p, i) => {
    const q = outline[(i + 1) % outline.length]!;
    const cross = p[0] * q[1] - q[0] * p[1];
    area += cross;
    x += (p[0] + q[0]) * cross;
    y += (p[1] + q[1]) * cross;
  });
  if (Math.abs(area) > 1) return [x / (3 * area), y / (3 * area)];
  const count = outline.length || 1;
  return [
    outline.reduce((sum, p) => sum + p[0], 0) / count,
    outline.reduce((sum, p) => sum + p[1], 0) / count,
  ];
}

/** 0 below `from`, 1 above `to`, smooth between. */
export function smoothStep(from: number, to: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

/** A repeatable random number generator, 0 to 1. */
export function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashText(text: string): number {
  let hash = 2166136261;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return hash >>> 0;
}

/** Moves all sides of a closed outline by `distance`, outwards if positive. */
export function offsetOutline(outline: readonly Point[], distance: number): Point[] {
  const outwards = signedArea(outline) >= 0 ? 1 : -1;
  const count = outline.length;
  const normalOf = (from: Point, to: Point): Point => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    return [((to[1] - from[1]) / length) * outwards, (-(to[0] - from[0]) / length) * outwards];
  };
  return outline.map((point, i) => {
    const a = normalOf(outline[(i + count - 1) % count]!, point);
    const b = normalOf(point, outline[(i + 1) % count]!);
    // Limits the corner length of very sharp angles.
    const scale = distance / Math.max(0.25, 1 + a[0] * b[0] + a[1] * b[1]);
    return [point[0] + (a[0] + b[0]) * scale, point[1] + (a[1] + b[1]) * scale];
  });
}

export function distanceToOutline(outline: readonly Point[], x: number, y: number): number {
  return nearestSide(outline, x, y).distance;
}
