/**
 * The outer outline of the buildings, from walls. Roofs name walls and do not
 * repeat the outline. A plan without garden data gets roofs from all its walls.
 */
import type { Point } from "./gardenData.ts";
import { isInside, nearestOnSegment, signedArea } from "./geometry.ts";

export interface OutlineWall {
  start: Point;
  end: Point;
  thickness: number;
}

/** Smaller outlines are chimneys or columns, not buildings. */
const MIN_AREA = 4 * 10_000;

interface Edge {
  a: number;
  b: number;
  half: number;
}

export function buildingOutlines(walls: readonly OutlineWall[]): Point[][] {
  const { nodes, edges } = graphOf(walls);
  const outlines: Point[][] = [];
  for (const component of componentsOf(nodes.length, edges)) {
    closeOpenEnds(nodes, component);
    const outline = offset(nodes, outerFace(nodes, component));
    if (Math.abs(signedArea(outline)) >= MIN_AREA) outlines.push(outline);
  }
  // A closed loop inside another building is not a building of its own.
  return outlines.filter(
    (outline) => !outlines.some((other) => other !== outline && outline.every(([x, y]) => isInside(other, x, y))),
  );
}

/** Joins wall ends that meet, and splits a wall where another one ends on it. */
function graphOf(walls: readonly OutlineWall[]): { nodes: Point[]; edges: Edge[] } {
  const nodes: Point[] = [];
  const reach = (thickness: number): number => thickness / 2 + 10;
  const nodeAt = (point: Point, thickness: number): number => {
    const found = nodes.findIndex((n) => Math.hypot(n[0] - point[0], n[1] - point[1]) <= reach(thickness));
    return found >= 0 ? found : nodes.push(point) - 1;
  };
  const ends = walls.map((wall) => ({
    a: nodeAt(wall.start, wall.thickness),
    b: nodeAt(wall.end, wall.thickness),
    thickness: wall.thickness,
  }));
  const edges: Edge[] = [];
  for (const { a, b, thickness } of ends) {
    if (a === b) continue;
    const on = nodes
      .map((point, node) => ({ node, near: nearestOnSegment(nodes[a]!, nodes[b]!, ...point) }))
      .filter(({ node, near }) => node !== a && node !== b && near.distance <= reach(thickness))
      .sort((left, right) => left.near.at - right.near.at)
      .map(({ node }) => node);
    const chain = [a, ...on, b];
    for (let i = 1; i < chain.length; i++) {
      const [from, to] = [chain[i - 1]!, chain[i]!];
      const same = edges.find((e) => (e.a === from && e.b === to) || (e.a === to && e.b === from));
      if (same) same.half = Math.max(same.half, thickness / 2);
      else edges.push({ a: from, b: to, half: thickness / 2 });
    }
  }
  return { nodes, edges };
}

function componentsOf(nodeCount: number, edges: Edge[]): Edge[][] {
  const root = Array.from({ length: nodeCount }, (_, i) => i);
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i]!)));
  for (const edge of edges) root[find(edge.a)] = find(edge.b);
  const components = new Map<number, Edge[]>();
  for (const edge of edges) {
    const key = find(edge.a);
    components.set(key, [...(components.get(key) ?? []), edge]);
  }
  return [...components.values()];
}

/** Adds a side between loose ends, the nearest pair first. */
function closeOpenEnds(nodes: Point[], edges: Edge[]): void {
  const degree = new Map<number, number>();
  for (const { a, b } of edges) {
    degree.set(a, (degree.get(a) ?? 0) + 1);
    degree.set(b, (degree.get(b) ?? 0) + 1);
  }
  const loose = [...degree].filter(([, count]) => count === 1).map(([node]) => node);
  const half = edges.reduce((sum, edge) => sum + edge.half, 0) / edges.length;
  const distance = (a: number, b: number): number =>
    Math.hypot(nodes[a]![0] - nodes[b]![0], nodes[a]![1] - nodes[b]![1]);
  while (loose.length > 1) {
    let best: [number, number] = [0, 1];
    for (let i = 0; i < loose.length; i++) {
      for (let j = i + 1; j < loose.length; j++) {
        if (distance(loose[i]!, loose[j]!) < distance(loose[best[0]]!, loose[best[1]]!)) best = [i, j];
      }
    }
    const [i, j] = best;
    // An interior wall with one loose end must not get a second side.
    if (!edges.some((e) => (e.a === loose[i] && e.b === loose[j]) || (e.a === loose[j] && e.b === loose[i]))) {
      edges.push({ a: loose[i]!, b: loose[j]!, half });
    }
    loose.splice(j, 1);
    loose.splice(i, 1);
  }
}

/** Walks the outer side of the graph, always with the sharpest turn outwards. */
function outerFace(nodes: Point[], edges: Edge[]): { node: number; half: number }[] {
  const neighbours = new Map<number, { node: number; half: number }[]>();
  for (const { a, b, half } of edges) {
    neighbours.set(a, [...(neighbours.get(a) ?? []), { node: b, half }]);
    neighbours.set(b, [...(neighbours.get(b) ?? []), { node: a, half }]);
  }
  const angle = (from: number, to: number): number =>
    Math.atan2(nodes[to]![1] - nodes[from]![1], nodes[to]![0] - nodes[from]![0]);
  const turn = (value: number): number => ((value % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

  const start = [...neighbours.keys()].reduce((best, node) =>
    nodes[node]![1] < nodes[best]![1] || (nodes[node]![1] === nodes[best]![1] && nodes[node]![0] < nodes[best]![0])
      ? node
      : best,
  );
  let node = start;
  // As if the walk arrives from above, where there is no wall.
  let back = -Math.PI / 2;
  const path: { node: number; half: number }[] = [];
  let first: number | null = null;
  for (let step = 0; step <= edges.length * 2; step++) {
    let next = neighbours.get(node)![0]!;
    let smallest = Infinity;
    for (const candidate of neighbours.get(node)!) {
      const delta = turn(angle(node, candidate.node) - back) || 2 * Math.PI;
      if (delta < smallest) [smallest, next] = [delta, candidate];
    }
    if (node === start) {
      if (first === next.node) break;
      first ??= next.node;
    }
    path.push({ node, half: next.half });
    back = angle(next.node, node);
    node = next.node;
  }
  // Removes walls that stick out of the building: there and back again.
  for (let i = 0; path.length > 2 && i < path.length; ) {
    const before = path[(i + path.length - 1) % path.length]!;
    const after = path[(i + 1) % path.length]!;
    if (before.node === after.node) {
      before.half = path[(i + 1) % path.length]!.half;
      const drop = [i, (i + 1) % path.length].sort((a, b) => b - a);
      for (const index of drop) path.splice(index, 1);
      i = 0;
    } else i++;
  }
  return path;
}

/** Moves each side outwards by half of its wall thickness. */
function offset(nodes: Point[], path: { node: number; half: number }[]): Point[] {
  const centre = path.map(({ node }) => nodes[node]!);
  const outwards = signedArea(centre) >= 0 ? 1 : -1;
  const sides = centre.map((a, i) => {
    const b = centre[(i + 1) % centre.length]!;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const direction: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
    const normal: Point = [direction[1] * outwards, -direction[0] * outwards];
    const shift = path[i]!.half;
    const move = (p: Point): Point => [p[0] + normal[0] * shift, p[1] + normal[1] * shift];
    return { from: move(a), to: move(b), direction };
  });
  const outline: Point[] = [];
  sides.forEach((side, i) => {
    const before = sides[(i + sides.length - 1) % sides.length]!;
    const cross = before.direction[0] * side.direction[1] - before.direction[1] * side.direction[0];
    if (Math.abs(cross) < 0.05) {
      // Nearly in line: keep the step between two wall thicknesses, if any.
      const step = Math.hypot(before.to[0] - side.from[0], before.to[1] - side.from[1]);
      if (step > 1) outline.push(before.to, side.from);
      return;
    }
    const t =
      ((side.from[0] - before.from[0]) * side.direction[1] - (side.from[1] - before.from[1]) * side.direction[0]) /
      cross;
    outline.push([before.from[0] + before.direction[0] * t, before.from[1] + before.direction[1] * t]);
  });
  return outline.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]);
}
