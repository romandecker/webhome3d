/** Invented neighbours, trees and forests. They are not a survey. */
import * as THREE from "three";
import type { Point } from "../gardenData.ts";
import { centreOf, isInside, seededRandom } from "../geometry.ts";
import type { FullPlant } from "../plants.ts";
import type { Height } from "../terrain.ts";
import { hillHeight, streetFrame } from "./ground.ts";
import { box, group, M, mesh, type Kit } from "./kit.ts";
import type { Wind } from "./perennials.ts";
import { addWoody, type Placement, type TreeModels, type TreeParts } from "./trees.ts";

/** Position along the street and away from it, in cm, then sizes in metres. */
type Neighbour = [s: number, q: number, width: number, depth: number, height: number, wall: string, roof: string, turn: number];

const NEIGHBOURS: Neighbour[] = [
  [-1900, 1900, 12, 9, 5.4, "#efe6d2", "#8c4a38", 0],
  [500, 2300, 11, 9, 3.2, "#e9e7e1", "#59534f", 0.1],
  [2700, 1800, 13, 9, 5.4, "#e8d9b4", "#7e4636", -0.05],
  [5200, 2400, 11, 8.5, 3.2, "#f0efeb", "#6a6260", 0.15],
  [-4600, 2100, 11, 9, 5.2, "#dfe3dc", "#84503f", 0],
  [-3200, 4200, 16, 10, 5.6, "#e6dfd0", "#7a4334", 1.5],
];
const STREET_TREES: [s: number, q: number][] = [
  [-700, 1500], [1500, 1700], [3900, 1500], [-3200, 1700], [1900, 3300],
  [-900, 3400], [6400, 1700], [300, 4600], [-5900, 2600], [3600, 3800],
];

export interface SurroundingsInput {
  boundary: Point[];
  streetEdge: number;
  height: Height;
  month: number;
  tree: FullPlant;
  wind: Wind;
}

export function buildSurroundings(
  kit: Kit,
  models: TreeModels,
  parts: TreeParts,
  { boundary, streetEdge, height, month, tree, wind }: SurroundingsInput,
): THREE.Group {
  const result = group();
  const random = seededRandom(77);
  const street = streetFrame(boundary, streetEdge);
  const along = -Math.atan2(street.along[1], street.along[0]);
  const [cx, cy] = centreOf(boundary);

  for (const [s, q, width, depth, tall, wallColor, roofColor, turn] of NEIGHBOURS) {
    const [x, y] = street.at(s, q);
    if (isInside(boundary, x, y)) continue;
    const wall = kit.material(wallColor);
    const roof = kit.material(roofColor);
    const glass = kit.material("#2b343a");
    const house = group(box(width, tall + 1, depth, wall, 0, tall / 2 - 0.5, 0));
    const rise = depth * 0.42;
    const gable = new THREE.Shape([
      new THREE.Vector2(-depth / 2, 0),
      new THREE.Vector2(0, rise),
      new THREE.Vector2(depth / 2, 0),
    ]);
    const attic = new THREE.ExtrudeGeometry(gable, { depth: width, bevelEnabled: false });
    attic.rotateY(Math.PI / 2).translate(-width / 2, tall, 0);
    house.add(mesh(attic, wall));
    const slope = Math.hypot(depth / 2 + 0.5, (rise * (depth / 2 + 0.5)) / (depth / 2));
    const pitch = Math.atan2(rise, depth / 2);
    for (const side of [-1, 1]) {
      const plane = box(width + 0.8, 0.16, slope, roof, 0, tall + rise / 2 - 0.12, side * (depth / 4 + 0.22));
      plane.rotation.x = side * pitch;
      house.add(plane);
      for (let i = 0; i < 3; i++) {
        const left = -width / 2 + (width * (i + 0.5)) / 3;
        house.add(box(1.1, 1.3, 0.06, glass, left, 1.6, side * (depth / 2 + 0.01)));
        if (tall > 4) house.add(box(1.1, 1.2, 0.06, glass, left, 4.2, side * (depth / 2 + 0.01)));
      }
    }
    house.position.set(x * M, height(x, y) * M, y * M);
    house.rotation.y = along + turn;
    result.add(house);
  }

  const places: Placement[] = [];
  const plantTree = (x: number, y: number, size: number): void => {
    if (isInside(boundary, x, y)) return;
    places.push({
      x: x * M, y: height(x, y) * M - 0.1, z: y * M, rotation: random() * 6,
      scaleX: size, scaleY: size, scaleZ: size,
    });
  };
  for (const [s, q] of STREET_TREES) plantTree(...street.at(s, q), 0.6 + 0.45 * random());
  for (let i = 0; i < 26; i++) {
    const a = Math.PI * (0.95 + (1.1 * i) / 26) + random() * 0.1;
    const r = 7500 + 5200 * random();
    plantTree(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 0.7 + 0.6 * random());
  }
  addWoody(result, kit, models, parts, "Umgebungsbaum", tree, places, month, wind, 3);
  result.add(forest(kit, [cx, cy], height, month, random));
  result.traverse((object) => {
    object.userData["noShadow"] = true;
  });
  return result;
}

/** Forest edges and hedges in the distance, as lumpy balls. */
function forest(kit: Kit, centre: Point, height: Height, month: number, random: () => number): THREE.InstancedMesh {
  const count = 720;
  const geometry = kit.own(new THREE.IcosahedronGeometry(1, 1));
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
    const f = 1 + 0.16 * Math.sin(x * 7 + y * 5) * Math.sin(z * 6 + y * 4);
    position.setXYZ(i, x * f, y * f, z * f);
  }
  const balls = new THREE.InstancedMesh(geometry, kit.material("#ffffff"), count);
  const bare = month <= 3 || month >= 11;
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  for (let i = 0; i < count; i++) {
    const ring = i % 6;
    const a = ring * 1.05 + 0.3 + (random() - 0.5) * (0.9 + ring * 0.06);
    const r = [150, 185, 230, 290, 340, 410][ring]! + random() * 34;
    const x = centre[0] * M + Math.cos(a) * r;
    const z = centre[1] * M + Math.sin(a) * r;
    const size = 4 + 4.5 * random();
    const angle = (Math.atan2(z - centre[1] * M, x - centre[0] * M) + Math.PI * 2) % (Math.PI * 2);
    dummy.position.set(x, height(x / M, z / M) * M + size * 0.55 + hillHeight(angle, r), z);
    dummy.scale.set(size, size * (1 + 0.3 * random()), size);
    dummy.rotation.y = random() * 6;
    dummy.updateMatrix();
    balls.setMatrixAt(i, dummy.matrix);
    const shade = bare ? "#5a5442" : month === 10
      ? ["#8a7a34", "#a0662e", "#5f7038"][i % 3]!
      : ["#3f5f2e", "#4a6c34", "#567a3c"][i % 3]!;
    balls.setColorAt(i, color.set(shade).multiplyScalar(0.8 + 0.35 * random()));
  }
  balls.computeBoundingSphere();
  return balls;
}
