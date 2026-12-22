/** Trees and shrubs from ez-tree, with leaves, blossom and fruit for the month. */
import * as THREE from "three";
import { Tree } from "../ezTree/ez-tree.js";
import { seededRandom } from "../geometry.ts";
import { inMonths, woodyLeafColor, type FullPlant } from "../plants.ts";
import type { Kit } from "./kit.ts";
import { foliageMaterial, type Wind } from "./perennials.ts";

interface Shape {
  seed: number;
  children: [number, number, number];
  length: [number, number, number, number];
  radius: [number, number, number, number];
  angle: [number, number, number];
  start: [number, number, number];
  force: number;
  leaf: "leafAsh" | "leafAspen" | "leafMaple";
  leaves: number;
  leafSize: number;
  gnarliness: [number, number, number, number];
  /** Fewer faces on the branches, for trees that are only seen from far. */
  coarse?: boolean;
}

const TREE: Shape = {
  seed: 5, children: [10, 5, 4], length: [16, 14, 8, 4], radius: [1.1, 0.6, 0.5, 0.45], angle: [58, 52, 48],
  start: [0.34, 0.25, 0.1], force: 0.012, leaf: "leafAspen", leaves: 9, leafSize: 2.4, gnarliness: [0.08, 0.16, 0.2, 0.1],
};
const SHRUB: Shape = {
  seed: 31, children: [10, 5, 3], length: [0.8, 17, 8, 4], radius: [0.5, 0.45, 0.45, 0.4], angle: [36, 48, 50],
  start: [0.2, 0.22, 0.1], force: 0.002, leaf: "leafAsh", leaves: 8, leafSize: 2.8, gnarliness: [0.1, 0.12, 0.15, 0.1],
};
const SPECIES: Record<string, Shape> = {
  "Fächerahorn": {
    seed: 21, children: [9, 5, 4], length: [8, 15, 8, 4], radius: [1, 0.55, 0.5, 0.45], angle: [66, 56, 45],
    start: [0.2, 0.3, 0.1], force: -0.004, leaf: "leafMaple", leaves: 9, leafSize: 2.7, gnarliness: [0.16, 0.22, 0.2, 0.15],
  },
  Felsenbirne: {
    seed: 11, children: [8, 5, 4], length: [3, 20, 9, 4], radius: [0.7, 0.55, 0.5, 0.4], angle: [32, 45, 48],
    start: [0.1, 0.3, 0.1], force: 0.014, leaf: "leafAsh", leaves: 8, leafSize: 2.4, gnarliness: [0.1, 0.1, 0.15, 0.1],
  },
  // Far trees: a quarter of the leaves, each one larger.
  Umgebungsbaum: {
    seed: 8, children: [7, 3, 2], length: [15, 15, 8, 4], radius: [1, 0.6, 0.5, 0.45], angle: [62, 52, 48],
    start: [0.22, 0.2, 0.1], force: 0.012, leaf: "leafAspen", leaves: 5, leafSize: 9, gnarliness: [0.08, 0.16, 0.2, 0.1],
    coarse: true,
  },
};

export interface Placement {
  /** Metres. */
  x: number;
  y: number;
  z: number;
  rotation: number;
  /** Factors on the size of the plant. */
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  /** Share of the full size that the data asks for. Young plants bear no fruit. */
  growth?: number;
}

interface Model {
  wood: THREE.BufferGeometry;
  leaves: THREE.BufferGeometry;
  /** Middle of each leaf, for blossom and fruit. */
  points: THREE.Vector3[];
  shape: Shape;
}

/** Grows each tree model once. A month or stage change uses it again. */
export class TreeModels {
  #models = new Map<string, Model>();

  get(name: string, plant: FullPlant, variant: number): Model {
    const key = [name, variant, plant.height, plant.width].join("|");
    let model = this.#models.get(key);
    if (!model) this.#models.set(key, (model = grow(name, plant, variant)));
    return model;
  }

  dispose(): void {
    for (const { wood, leaves } of this.#models.values()) {
      wood.dispose();
      leaves.dispose();
    }
    this.#models.clear();
  }
}

function grow(name: string, plant: FullPlant, variant: number): Model {
  const shape = SPECIES[name] ?? (plant.form === "shrub" ? SHRUB : TREE);
  const tree = new Tree();
  const options = tree.options;
  options.seed = shape.seed + variant * 97;
  options.bark.textured = false;
  options.branch.levels = 3;
  for (let k = 0; k < 4; k++) {
    if (k < 3) options.branch.children[k] = shape.children[k]!;
    options.branch.length[k] = shape.length[k]!;
    options.branch.radius[k] = shape.radius[k]!;
    options.branch.gnarliness[k] = shape.gnarliness[k]!;
    options.branch.taper[k] = 0.75;
    options.branch.sections[k] = (shape.coarse ? [4, 3, 2, 1] : [7, 5, 3, 2])[k]!;
    options.branch.segments[k] = (shape.coarse ? [5, 3, 3, 3] : [8, 5, 3, 3])[k]!;
    options.branch.twist[k] = 0;
    if (k > 0) {
      options.branch.angle[k] = shape.angle[k - 1]!;
      options.branch.start[k] = shape.start[k - 1]!;
    }
  }
  options.branch.force.direction = { x: 0, y: 1, z: 0 };
  options.branch.force.strength = shape.force;
  Object.assign(options.leaves, {
    count: shape.leaves,
    size: shape.leafSize,
    sizeVariance: 0.5,
    start: 0.1,
    angle: 50,
    billboard: "double",
  });
  tree.generate();

  const wood = tree.branchesMesh.geometry;
  const leaves = tree.leavesMesh.geometry;
  tree.branchesMesh.material.dispose();
  tree.leavesMesh.material.dispose();
  wood.computeBoundingBox();
  leaves.computeBoundingBox();
  const bounds = leaves.boundingBox!.clone().union(wood.boundingBox!);
  const spread = Math.max(bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z);
  const up = (plant.height * 0.01) / bounds.max.y;
  const out = (plant.width * 0.01) / spread;
  wood.scale(out, up, out);
  leaves.scale(out, up, out);

  // Normals from the middle of the crown, and darker leaves inside. So the
  // crown looks full, not like cardboard.
  const position = leaves.getAttribute("position");
  const normal = leaves.getAttribute("normal");
  const colors = new Float32Array(position.count * 3);
  const middle = new THREE.Vector3(0, plant.height * 0.0055, 0);
  const random = seededRandom(variant + 5);
  const points: THREE.Vector3[] = [];
  const corner = new THREE.Vector3();
  for (let i = 0; i + 3 < position.count; i += 4) {
    const shade = 0.85 + 0.3 * random();
    const centre = new THREE.Vector3();
    for (let k = 0; k < 4; k++) centre.add(corner.fromBufferAttribute(position, i + k));
    centre.multiplyScalar(0.25);
    points.push(centre);
    const out = centre.clone().sub(middle);
    out.x /= (plant.width * 0.01) / 2;
    out.z /= (plant.width * 0.01) / 2;
    out.y /= plant.height * 0.005;
    const depth = 0.55 + 0.5 * Math.min(1, out.length());
    out.normalize();
    for (let k = 0; k < 4; k++) {
      normal.setXYZ(i + k, out.x, out.y * 0.8 + 0.35, out.z);
      colors.set([shade * depth, shade * depth, shade * depth], (i + k) * 3);
    }
  }
  leaves.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return { wood, leaves, points, shape };
}

/** Shared by all woody plants of one scene. */
export interface TreeParts {
  bark: THREE.Material;
  blossom: THREE.Material;
  blossomShape: THREE.BufferGeometry;
  fruit: THREE.Material;
  fruitShape: THREE.BufferGeometry;
}

export function treeParts(kit: Kit): TreeParts {
  const texture = kit.own(blossomTexture());
  return {
    bark: kit.material("#d8cfc6", { map: kit.textures.bark }),
    blossom: kit.own(new THREE.MeshStandardMaterial({ map: texture, alphaTest: 0.4, side: THREE.DoubleSide })),
    blossomShape: kit.own(new THREE.PlaneGeometry(0.13, 0.13)),
    fruit: kit.own(new THREE.MeshStandardMaterial()),
    fruitShape: kit.own(new THREE.IcosahedronGeometry(0.028, 0)),
  };
}

function blossomTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  for (const [x, y, r] of [[40, 42, 34], [88, 50, 34], [60, 90, 34]] as const) {
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + x;
      context.fillStyle = k % 2 ? "#fff" : "#f3f3f3";
      context.beginPath();
      context.ellipse(x + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.52, r * 0.38, a, 0, 7);
      context.fill();
    }
    context.fillStyle = "#d9b45a";
    context.beginPath();
    context.arc(x, y, r * 0.16, 0, 7);
    context.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Adds all plants of one species: wood, leaves, blossom and fruit. */
export function addWoody(
  target: THREE.Group,
  kit: Kit,
  models: TreeModels,
  parts: TreeParts,
  name: string,
  plant: FullPlant,
  places: Placement[],
  month: number,
  wind: Wind,
  variant = 0,
): void {
  if (places.length === 0) return;
  const model = models.get(name, plant, variant);
  const dummy = new THREE.Object3D();
  const matrixOf = (place: Placement): THREE.Matrix4 => {
    dummy.position.set(place.x, place.y, place.z);
    dummy.rotation.set(0, place.rotation, 0);
    dummy.scale.set(place.scaleX, place.scaleY, place.scaleZ);
    dummy.updateMatrix();
    return dummy.matrix.clone();
  };
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material): void => {
    const instances = new THREE.InstancedMesh(geometry, material, places.length);
    places.forEach((place, i) => instances.setMatrixAt(i, matrixOf(place)));
    instances.computeBoundingSphere();
    target.add(instances);
  };
  add(model.wood, parts.bark);

  const leafColor = woodyLeafColor(plant, month);
  if (leafColor) {
    const color = new THREE.Color(leafColor.from).lerp(new THREE.Color(leafColor.to), leafColor.mix);
    const map = kit.textures[model.shape.leaf];
    const material = foliageMaterial(
      new THREE.MeshStandardMaterial({
        map,
        color: color.clone().multiplyScalar(1.5),
        vertexColors: true,
        alphaTest: 0.45,
        emissive: color.clone(),
        emissiveMap: map,
        emissiveIntensity: 0.12,
      }),
      wind,
    );
    add(model.leaves, kit.own(material));
  }

  const scatter = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    each: number,
    spread: number,
    colorText: string,
  ): void => {
    const instances = new THREE.InstancedMesh(geometry, material, places.length * each);
    const random = seededRandom(9 + variant);
    const color = new THREE.Color();
    let k = 0;
    for (const place of places) {
      const base = matrixOf(place);
      const size = Math.sqrt(place.scaleY) || 1;
      for (let i = 0; i < each; i++) {
        const point = model.points[Math.floor(random() * model.points.length)]!;
        dummy.position.set(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(spread).add(point);
        dummy.rotation.set(random() * 6, random() * 6, random() * 6);
        dummy.scale.setScalar((0.8 + 0.5 * random()) / size);
        dummy.updateMatrix();
        instances.setMatrixAt(k, base.clone().multiply(dummy.matrix));
        instances.setColorAt(k++, color.set(colorText).multiplyScalar(0.85 + 0.25 * random()));
      }
    }
    instances.computeBoundingSphere();
    target.add(instances);
  };
  if (plant.flowerColor && inMonths(month, plant.flowerMonths)) {
    scatter(parts.blossomShape, parts.blossom, plant.form === "tree" ? 2600 : 420, 0.16, plant.flowerColor);
  }
  const bears = places.some((place) => (place.growth ?? 1) > 0.7);
  if (bears && plant.fruitColor && inMonths(month, plant.fruitMonths)) {
    scatter(parts.fruitShape, parts.fruit, 150, 0.12, plant.fruitColor);
  }
}
