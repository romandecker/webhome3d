/**
 * The garden objects. Each type is built around the origin, front to +z, in
 * metres. The sizes come from the plan object.
 */
import * as THREE from "three";
import type { ObjectType } from "../objectLook.ts";
import { box, cylinder, group, mesh, rod, scaleUv, type Kit, type Vector } from "./kit.ts";

export interface ObjectSize {
  /** Metres. */
  width: number;
  depth: number;
  height: number;
}

export interface BuiltObject {
  object: THREE.Group;
  /** Where a lamp on the object gives light, in the frame of the object. */
  lamp?: Vector;
  /** Vegetables of a raised bed, in the frame of the object. */
  plants?: { plant: string; x: number; y: number; z: number; rotation: number }[];
}

const METAL = "#8d9296";
const DARK = "#33383d";
const STEEL = "#566066";

/** A box with the texture repeated, `u` times along and `v` times up. */
function textured(kit: Kit, texture: keyof Kit["textures"], color: string, w: number, h: number, d: number,
  u: number, v: number, x = 0, y = 0, z = 0): THREE.Mesh {
  return mesh(scaleUv(new THREE.BoxGeometry(w, h, d), u, v), kit.material(color, { map: kit.textures[texture] }), x, y, z);
}

type Build = (kit: Kit, size: ObjectSize) => BuiltObject;

const shed: Build = (kit, { width: w, depth: d, height: h }) => {
  const dark = kit.material(DARK);
  const metal = kit.material(METAL);
  const trim = kit.material("#c9ad92", { map: kit.textures.wood });
  const result = group(textured(kit, "concrete", "#b5b2aa", w + 0.2, 0.5, d + 0.2, w, 1, 0, -0.2, 0));
  const wall = (length: number, x: number, z: number, turn: number): void => {
    const side = textured(kit, "wood", "#fff1de", length, h - 0.1, 0.06, length / 1.2, 1, x, h / 2 + 0.03, z);
    side.rotation.y = turn;
    result.add(side);
  };
  wall(w, 0, -d / 2 + 0.03, 0);
  wall(d - 0.1, -w / 2 + 0.03, 0, Math.PI / 2);
  wall(d - 0.1, w / 2 - 0.03, 0, Math.PI / 2);
  wall(w, 0, d / 2 - 0.03, 0);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) result.add(box(0.1, h, 0.1, trim, x * (w / 2 - 0.02), h / 2, z * (d / 2 - 0.02)));
  }
  // A sloped roof that projects over the door.
  const roof = box(w + 0.5, 0.09, d + 0.75, dark, 0, h + 0.12, 0.12);
  const lining = textured(kit, "wood", "#fff1de", w + 0.4, 0.05, d + 0.65, 2, 2, 0, h + 0.05, 0.12);
  roof.rotation.x = lining.rotation.x = 0.055;
  result.add(roof, lining);
  const door = -Math.min(0.55, w / 4);
  const front = d / 2;
  result.add(
    box(0.98, 2.02, 0.05, dark, door, 1.06, front + 0.015),
    textured(kit, "wood", "#a9c0b4", 0.86, 1.9, 0.04, 0.8, 1, door, 1.04, front + 0.04),
    box(0.03, 0.18, 0.05, metal, door + 0.35, 1.05, front + 0.08),
  );
  const window = Math.min(0.72, w / 4);
  result.add(
    box(0.9, 0.72, 0.05, dark, window, 1.42, front + 0.015),
    box(0.8, 0.62, 0.04, kit.material("#27343a", { roughness: 0.05, metalness: 0.3 }), window, 1.42, front + 0.03),
    box(0.03, 0.62, 0.05, dark, window, 1.42, front + 0.035),
  );
  result.add(cylinder(0.045, 0.045, 0.16, dark, 0.1, 2.0, front + 0.1));
  return { object: result, lamp: [0.1, 1.9, front + 0.3] };
};

const raisedBed: Build = (kit, { width: w, depth: d, height: h }) => {
  const result = group();
  const boards = 5;
  for (let i = 0; i < boards; i++) {
    const y = (h / boards) * (i + 0.5);
    const each = h / boards - 0.012;
    for (const side of [-1, 1]) {
      result.add(
        textured(kit, "wood", "#ffeedb", w, each, 0.04, 0.25, 1, 0, y, (side * d) / 2),
        textured(kit, "wood", "#ffeedb", 0.04, each, d, 0.25, 1, (side * w) / 2, y, 0),
      );
    }
  }
  const rim = kit.material("#e8cdb0", { map: kit.textures.wood });
  for (const side of [-1, 1]) {
    result.add(
      box(w + 0.16, 0.035, 0.12, rim, 0, h + 0.01, side * (d / 2 - 0.02)),
      box(0.12, 0.035, d + 0.1, rim, side * (w / 2 - 0.02), h + 0.01, 0),
    );
  }
  result.add(textured(kit, "mulch", "#b0917c", w - 0.06, 0.1, d - 0.06, w, d, 0, h - 0.11, 0));
  const rows = ["Salat", "Mangold", "Schnittlauch", "Salat"];
  const plants: NonNullable<BuiltObject["plants"]> = [];
  for (let i = 0; i < 7; i++) {
    for (let j = 0; j < rows.length; j++) {
      plants.push({ plant: rows[j]!, x: ((i - 3) * w) / 7.4, y: h - 0.06, z: ((j - 1.5) * d) / 4.6, rotation: i * 2.1 });
    }
  }
  return { object: result, plants };
};

const sandbox: Build = (kit, { width: w, depth: d }) => {
  const wood = "#ffeedb";
  const seat = kit.material("#fff4e4", { map: kit.textures.boards });
  const result = group();
  for (const s of [-1, 1]) {
    result.add(
      textured(kit, "wood", wood, w, 0.3, 0.05, 0.3, 1, 0, 0.1, (s * d) / 2),
      textured(kit, "wood", wood, 0.05, 0.3, d, 0.3, 1, (s * w) / 2, 0.1, 0),
      box(w + 0.16, 0.035, 0.2, seat, 0, 0.26, s * (d / 2 - 0.02)),
      box(0.2, 0.035, d + 0.16, seat, s * (w / 2 - 0.02), 0.262, 0),
    );
  }
  const sand = new THREE.PlaneGeometry(w - 0.05, d - 0.05, 16, 16).rotateX(-Math.PI / 2);
  const position = sand.getAttribute("position");
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const heap = 0.13 * Math.exp(-((x + 0.35) ** 2 + (z - 0.3) ** 2) * 9);
    position.setY(i, 0.11 + 0.035 * Math.sin(x * 5 + 1) * Math.cos(z * 4) + heap);
  }
  sand.computeVertexNormals();
  result.add(mesh(sand, kit.material("#e0c795")));
  const bucket = cylinder(0.09, 0.065, 0.15, kit.material("#d8432f"), 0.35, 0.2, -0.3);
  bucket.rotation.z = 0.2;
  const spade = box(0.05, 0.015, 0.28, kit.material("#f1b52c"), 0.5, 0.16, 0.1);
  spade.rotation.y = 0.7;
  result.add(bucket, cylinder(0.045, 0.07, 0.1, kit.material("#2f7fc0"), 0.05, 0.17, 0.5), spade);
  return { object: result };
};

/** A square grid of dark threads, for the safety net. */
function netTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const context = canvas.getContext("2d")!;
  context.strokeStyle = "#1e2226";
  context.lineWidth = 3;
  context.strokeRect(0, 0, 32, 32);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

const trampoline: Build = (kit, { width }) => {
  const radius = width / 2;
  const steel = kit.material(STEEL);
  const result = group();
  const ring = (r: number, y: number, tube: number, material: THREE.Material): void => {
    result.add(mesh(new THREE.TorusGeometry(r, tube, 6, 40).rotateX(Math.PI / 2), material, 0, y, 0));
  };
  ring(radius - 0.03, 0.75, 0.025, steel);
  result.add(cylinder(radius - 0.3, radius - 0.3, 0.012, kit.material("#3b4348"), 0, 0.75, 0, 40));
  const pad = new THREE.RingGeometry(radius - 0.32, radius, 40).rotateX(-Math.PI / 2);
  result.add(mesh(pad, kit.material("#4f7d62", { side: THREE.DoubleSide }), 0, 0.775, 0));
  const posts = 8;
  for (let i = 0; i < posts; i++) {
    const a = (i / posts) * Math.PI * 2;
    const [c, s] = [Math.cos(a) * radius, Math.sin(a) * radius];
    result.add(rod([c, 0, s], [c, 2.5, s], 0.02, steel));
    if (i % 2 === 0) {
      const b = ((i + 1) / posts) * Math.PI * 2;
      result.add(rod([c, 0.02, s], [Math.cos(b) * radius, 0.02, Math.sin(b) * radius], 0.02, steel));
    }
  }
  ring(radius - 0.01, 2.5, 0.014, kit.material("#1f2327"));
  const net = kit.own(netTexture());
  const wall = new THREE.CylinderGeometry(radius - 0.02, radius - 0.02, 1.7, 40, 1, true);
  result.add(mesh(scaleUv(wall, radius * 2 * Math.PI * 16, 27), kit.material("#ffffff",
    { map: net, side: THREE.DoubleSide, opacity: 0.6 }), 0, 1.63, 0));
  // Ladder.
  const ladder = (from: Vector, to: Vector): void => {
    result.add(rod(from, to, 0.018, steel));
  };
  ladder([0.2, 0, radius + 0.35], [0.2, 0.75, radius + 0.03]);
  ladder([-0.2, 0, radius + 0.35], [-0.2, 0.75, radius + 0.03]);
  result.add(box(0.4, 0.03, 0.09, steel, 0, 0.28, radius + 0.23), box(0.4, 0.03, 0.09, steel, 0, 0.52, radius + 0.12));
  return { object: result };
};

const clothesDryer: Build = (kit, { width }) => {
  const radius = width / 2;
  const steel = kit.material(METAL);
  const line = kit.material("#e8ecee");
  const result = group(
    cylinder(0.026, 0.026, 2, steel, 0, 1, 0),
    cylinder(0.05, 0.06, 0.06, kit.material(DARK), 0, 0.02, 0),
  );
  const arms: Vector[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.5;
    const tip: Vector = [Math.cos(a) * radius, 1.98, Math.sin(a) * radius];
    arms.push(tip);
    result.add(rod([0, 1.35, 0], tip, 0.012, steel));
  }
  for (let k = 3; k <= 8; k++) {
    for (let i = 0; i < 4; i++) {
      const f = k / 8;
      const at = (p: Vector): Vector => [p[0] * f, 1.35 + 0.63 * f, p[2] * f];
      result.add(rod(at(arms[i]!), at(arms[(i + 1) % 4]!), 0.0025, line, 3));
    }
  }
  ["#f4f3ee", "#7fa8c9", "#e6c36a", "#f4f3ee", "#d98877"].forEach((color, i) => {
    const [a, b] = i < 3 ? [arms[0]!, arms[1]!] : [arms[1]!, arms[2]!];
    const from = i < 3 ? 0.08 + i * 0.3 : 0.15 + (i - 3) * 0.38;
    const share = 0.24;
    const height = [0.75, 0.5, 0.62, 0.8, 0.45][i]!;
    const middle = from + share / 2;
    const cloth = new THREE.PlaneGeometry(Math.hypot(b[0] - a[0], b[2] - a[2]) * share, height, 6, 3);
    const position = cloth.getAttribute("position");
    for (let j = 0; j < position.count; j++) {
      position.setZ(j, Math.sin(position.getX(j) * 14 + i) * 0.018 * (0.5 - position.getY(j) / height));
    }
    cloth.computeVertexNormals();
    const hung = mesh(cloth, kit.material(color, { side: THREE.DoubleSide }),
      a[0] + (b[0] - a[0]) * middle, 1.98 - height / 2, a[2] + (b[2] - a[2]) * middle);
    hung.rotation.y = -Math.atan2(b[2] - a[2], b[0] - a[0]);
    result.add(hung);
  });
  return { object: result };
};

const mowerStation: Build = (kit) => {
  const dark = kit.material("#24292d");
  const result = group(box(0.62, 0.03, 0.75, dark, 0, 0.02, 0.1), box(0.5, 0.3, 0.14, dark, 0, 0.17, -0.3));
  const roof = box(0.85, 0.03, 0.95, kit.material("#3d454b"), 0, 0.52, 0);
  roof.rotation.x = 0.08;
  result.add(roof, box(0.03, 0.5, 0.8, dark, -0.4, 0.26, -0.05), box(0.03, 0.5, 0.8, dark, 0.4, 0.26, -0.05));
  result.add(box(0.04, 0.02, 0.01, kit.material("#39d26b", { emissive: "#39d26b" }), 0, 0.27, -0.22));
  // The robot mower waits in its station.
  const body = mesh(new THREE.SphereGeometry(0.27, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), kit.material("#30363a"), 0, 0.07, 0.12);
  body.scale.set(1, 0.6, 1.25);
  result.add(body, box(0.1, 0.03, 0.2, kit.material("#e06a2a"), 0, 0.22, 0.12));
  for (const x of [-0.24, 0.24]) {
    const wheel = cylinder(0.1, 0.1, 0.06, kit.material("#17191b"), x, 0.1, 0.02);
    wheel.rotation.z = Math.PI / 2;
    result.add(wheel);
  }
  return { object: result };
};

const heatPump: Build = (kit) => {
  const white = kit.material("#e3e5e4");
  const dark = kit.material("#2d3236");
  const result = group(
    box(1.05, 0.1, 0.5, kit.material("#aaa79f"), 0, 0.02, 0),
    box(1, 0.85, 0.38, white, 0, 0.53, 0),
  );
  const fan = cylinder(0.33, 0.33, 0.02, dark, -0.12, 0.53, 0.19, 24);
  fan.rotation.x = Math.PI / 2;
  result.add(fan);
  for (let i = -4; i <= 4; i++) {
    result.add(box(0.64 * Math.sqrt(1 - (i / 5) ** 2), 0.012, 0.02, white, -0.12, 0.53 + i * 0.065, 0.205));
  }
  return { object: result };
};

const cover: Build = (kit, { width }) => {
  const radius = width / 2;
  return {
    object: group(
      cylinder(radius, radius * 1.05, 0.06, kit.material("#8f918f"), 0, 0.01, 0, 24),
      cylinder(radius * 0.77, radius * 0.77, 0.02, kit.material("#4a4f52"), 0, 0.045, 0, 24),
    ),
  };
};

const diningTable: Build = (kit) => {
  const dark = kit.material(DARK);
  const fabric = kit.material("#7d8a86");
  const result = group(textured(kit, "boards", "#fff0dd", 2, 0.04, 0.95, 1.6, 1, 0, 0.74, 0));
  for (const x of [-0.88, 0.88]) {
    for (const z of [-0.38, 0.38]) result.add(box(0.06, 0.72, 0.06, dark, x, 0.36, z));
  }
  const chair = (x: number, z: number, turn: number): void => {
    const seat = group(box(0.48, 0.05, 0.46, fabric, 0, 0.45, 0));
    const back = box(0.48, 0.42, 0.045, fabric, 0, 0.7, -0.23);
    back.rotation.x = -0.15;
    seat.add(back);
    for (const a of [-0.21, 0.21]) {
      for (const b of [-0.2, 0.2]) seat.add(box(0.025, 0.45, 0.025, dark, a, 0.22, b));
    }
    seat.position.set(x, 0, z);
    seat.rotation.y = turn;
    result.add(seat);
  };
  for (const x of [-0.6, 0.02, 0.62]) {
    chair(x, 0.72, Math.PI + x * 0.1);
    chair(x, -0.72, x * 0.1);
  }
  const bowl = new THREE.SphereGeometry(0.17, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  result.add(mesh(bowl, kit.material("#e9e4d8", { side: THREE.DoubleSide }), 0.1, 0.93, 0));
  const fruit = new THREE.SphereGeometry(0.045, 8, 6);
  for (let i = 0; i < 7; i++) {
    const color = ["#e8902c", "#c93a2b", "#8fae3a"][i % 3]!;
    result.add(mesh(fruit.clone(), kit.material(color), 0.1 + Math.cos(i) * 0.08, 0.9 + (i % 2) * 0.03, Math.sin(i) * 0.08));
  }
  fruit.dispose();
  return { object: result };
};

const lounge: Build = (kit) => {
  const dark = kit.material(DARK);
  const pad = kit.material("#d6d0c4");
  const result = group();
  const part = (w: number, h: number, t: number, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
    const item = box(w, h, t, material, x, y, z);
    result.add(item);
    return item;
  };
  part(2.2, 0.1, 0.8, dark, 0, 0.2, -0.5);
  part(0.8, 0.1, 1.5, dark, -0.7, 0.2, 0.6);
  for (let i = 0; i < 3; i++) {
    part(0.7, 0.16, 0.74, pad, -0.72 + i * 0.72, 0.34, -0.46);
    part(0.68, 0.4, 0.16, pad, -0.72 + i * 0.72, 0.6, -0.8).rotation.x = -0.18;
  }
  part(0.72, 0.16, 0.68, pad, -0.7, 0.34, 0.28);
  part(0.72, 0.16, 0.68, pad, -0.7, 0.34, 0.98);
  part(2.2, 0.5, 0.06, dark, 0, 0.45, -0.92);
  part(0.06, 0.5, 2.2, dark, -1.1, 0.45, 0.25);
  part(0.42, 0.42, 0.13, kit.material("#6f8f86"), 0.45, 0.6, -0.62).rotation.set(-0.3, 0.1, 0.1);
  part(0.42, 0.42, 0.13, kit.material("#d8a24a"), -0.55, 0.6, -0.58).rotation.set(-0.3, 0.4, -0.1);
  part(0.9, 0.05, 0.6, kit.material("#fff0dd", { map: kit.textures.boards }), 0.45, 0.36, 0.45);
  for (const x of [0.08, 0.82]) {
    for (const z of [0.2, 0.7]) part(0.04, 0.34, 0.04, dark, x, 0.17, z);
  }
  return { object: result };
};

/** The length runs along x, and the front is +x. */
const car: Build = (kit) => {
  const paint = kit.material("#7e2f2b", { roughness: 0.3, metalness: 0.4 });
  const glass = kit.material("#141a1e", { roughness: 0.06, metalness: 0.4 });
  const tyre = kit.material("#1a1c1e");
  const result = group();
  type Step = [x: number, y: number, cx?: number, cy?: number];
  const profile = (steps: Step[], width: number, material: THREE.Material, bevel: number): THREE.Mesh => {
    const shape = new THREE.Shape();
    steps.forEach(([x, y, cx, cy], i) => {
      if (i === 0) shape.moveTo(x, y);
      else if (cx !== undefined) shape.quadraticCurveTo(cx, cy!, x, y);
      else shape.lineTo(x, y);
    });
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: width - 2 * bevel,
      bevelEnabled: true,
      bevelSize: bevel,
      bevelThickness: bevel,
      bevelSegments: 3,
      curveSegments: 8,
    });
    geometry.translate(0, 0, -width / 2 + bevel);
    const item = new THREE.Mesh(geometry, material);
    result.add(item);
    return item;
  };
  profile([[-2, 0.3], [2, 0.3], [2.06, 0.62, 2.1, 0.42], [1.95, 0.86, 2.05, 0.8], [1.05, 0.98, 1.6, 0.95],
    [-1.95, 1.02], [-2.06, 0.7, -2.06, 0.95], [-2, 0.3]], 1.76, paint, 0.08);
  profile([[1.02, 0.97], [0.35, 1.42, 0.75, 1.3], [-0.4, 1.5, 0, 1.52], [-1.5, 1.36, -1.1, 1.49],
    [-1.88, 1, -1.75, 1.3]], 1.5, glass, 0.1);
  profile([[0.42, 1.42], [-0.4, 1.52, 0, 1.54], [-1.52, 1.38, -1.1, 1.51], [-1.5, 1.34], [-0.4, 1.46, -1.1, 1.46],
    [0.4, 1.39, 0, 1.47]], 1.4, paint, 0.06).position.y = 0.02;
  for (const x of [-1.28, 1.28]) {
    for (const z of [-0.8, 0.8]) {
      const wheel = cylinder(0.33, 0.33, 0.22, tyre, x, 0.33, z, 24);
      const hub = cylinder(0.21, 0.21, 0.23, kit.material("#b9bec2"), x, 0.33, z, 10);
      wheel.rotation.x = hub.rotation.x = Math.PI / 2;
      result.add(wheel, hub);
    }
  }
  for (const z of [-0.6, 0.6]) {
    result.add(
      box(0.06, 0.1, 0.34, kit.material("#f4f6f8"), 2, 0.7, z),
      box(0.05, 0.1, 0.34, kit.material("#a11f1c"), -2.03, 0.8, z),
    );
  }
  return { object: result };
};

const BUILDERS: Record<ObjectType, Build> = {
  shed,
  raisedBed,
  sandbox,
  trampoline,
  clothesDryer,
  mowerStation,
  heatPump,
  cover,
  diningTable,
  lounge,
  car,
};

/** These types have one shape. It is fitted to the size of the plan object. */
const FITTED: ObjectType[] = ["diningTable", "lounge", "car", "heatPump", "mowerStation"];

export function buildObject(kit: Kit, type: ObjectType, size: ObjectSize): BuiltObject {
  const built = BUILDERS[type](kit, size);
  if (!FITTED.includes(type)) return built;
  built.object.updateMatrixWorld(true);
  const bounds = new THREE.Box3().setFromObject(built.object);
  const centre = bounds.getCenter(new THREE.Vector3());
  const extent = bounds.getSize(new THREE.Vector3());
  for (const child of built.object.children) {
    child.position.x -= centre.x;
    child.position.z -= centre.z;
  }
  const fitted = group(built.object);
  fitted.scale.set(size.width / extent.x, 1, size.depth / extent.z);
  return { object: fitted };
}
