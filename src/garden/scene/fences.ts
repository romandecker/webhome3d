/** Fences with gates, and the bodies of the garden lamps. */
import * as THREE from "three";
import type { Fence, Light, Point } from "../gardenData.ts";
import type { Height } from "../terrain.ts";
import { box, cylinder, group, M, mesh, rod, type Kit, type Vector } from "./kit.ts";

/** Wires of a chain link fence, on a canvas. One repeat is 6 cm. */
function meshTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d")!;
  context.strokeStyle = "#5d6b62";
  context.lineWidth = 4.5;
  context.beginPath();
  context.moveTo(0, 0);
  context.lineTo(64, 64);
  context.moveTo(64, 0);
  context.lineTo(0, 64);
  context.stroke();
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** `ground` is the height in cm. */
export function buildFence(kit: Kit, fence: Fence, ground: Height): THREE.Group {
  const result = group();
  const height = fence.height * M;
  const post = kit.material("#46544b");
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const posts: Vector[] = [];
  let vertices = 0;
  const wire = (from: Vector, to: Vector): void => {
    result.add(rod(from, to, 0.004, post, 3));
  };
  for (const line of fence.lines) {
    for (let i = 0; i + 1 < line.length; i++) {
      const a = line[i]!;
      const b = line[i + 1]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const parts = Math.max(1, Math.round(length / 250));
      let last: Vector | null = null;
      for (let j = 0; j <= parts; j++) {
        const x = a[0] + ((b[0] - a[0]) * j) / parts;
        const y = a[1] + ((b[1] - a[1]) * j) / parts;
        const foot: Vector = [x * M, ground(x, y) * M, y * M];
        posts.push(foot);
        positions.push(foot[0], foot[1] + 0.03, foot[2], foot[0], foot[1] + height, foot[2]);
        const u = (length * M * j) / parts / 0.06;
        uvs.push(u, 0, u, height / 0.06);
        if (last) {
          indices.push(vertices - 2, vertices, vertices - 1, vertices - 1, vertices, vertices + 1);
          for (const lift of [0.05, height]) {
            wire([last[0], last[1] + lift, last[2]], [foot[0], foot[1] + lift, foot[2]]);
          }
        }
        last = foot;
        vertices += 2;
      }
    }
  }
  const net = new THREE.BufferGeometry();
  net.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  net.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  net.setIndex(indices);
  net.computeVertexNormals();
  const texture = kit.own(meshTexture());
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
    alphaTest: 0.05,
  });
  result.add(mesh(net, kit.own(material)));
  for (const [x, y, z] of posts) {
    result.add(cylinder(0.025, 0.025, height + 0.12, post, x, y + height / 2, z, 6));
  }
  for (const gate of fence.gates ?? []) result.add(buildGate(kit, gate.from, gate.to, height, ground));
  return result;
}

/** A gate that stands open. */
function buildGate(kit: Kit, from: Point, to: Point, height: number, ground: Height): THREE.Group {
  const post = kit.material("#46544b");
  const width = Math.hypot(to[0] - from[0], to[1] - from[1]) * M;
  const leaf = group();
  for (const x of [0.02, width - 0.02]) leaf.add(box(0.04, height, 0.04, post, x, height / 2, 0));
  for (const y of [0.03, height - 0.02]) leaf.add(box(width, 0.04, 0.04, post, width / 2, y, 0));
  for (let i = 1; i < 9; i++) leaf.add(box(0.015, height, 0.015, post, (width * i) / 9, height / 2, 0));
  const y = Math.max(ground(...from), ground(...to)) * M;
  leaf.position.set(from[0] * M, y + 0.06, from[1] * M);
  leaf.rotation.y = -Math.atan2(to[1] - from[1], to[0] - from[0]) + 1.15;
  return leaf;
}

/**
 * The body of a lamp, with `glass` as the part that glows. `ceiling` is the
 * height in cm above a lamp in a roof. Also returns where its light comes from.
 */
export function buildLamp(
  kit: Kit,
  light: Light,
  ground: number,
  ceiling: number,
  glass: THREE.Material,
): { body: THREE.Group; lamp: { position: THREE.Vector3; power: number } } {
  const dark = kit.material("#2f3438");
  const floor = ground * M;
  const result = group();
  if (light.type === "spot") {
    result.add(cylinder(0.055, 0.055, 0.02, glass, 0, ceiling * M - 0.01, 0));
  } else if (light.type === "wall") {
    result.add(box(0.1, 0.22, 0.1, dark, 0, 2, 0), box(0.075, 0.02, 0.075, glass, 0, 1.88, 0));
  } else if (light.type === "bollard") {
    result.add(
      cylinder(0.05, 0.05, 0.5, dark, 0, floor + 0.25, 0),
      cylinder(0.048, 0.048, 0.07, glass, 0, floor + 0.47, 0),
      cylinder(0.06, 0.06, 0.02, dark, 0, floor + 0.52, 0),
    );
  } else if (light.type === "uplight") {
    const body = cylinder(0.045, 0.06, 0.12, dark, 0, floor + 0.12, 0);
    body.rotation.x = 0.5;
    result.add(body, cylinder(0.04, 0.04, 0.01, glass, 0, floor + 0.19, 0.03));
  }
  result.position.set(light.x * M, 0, light.y * M);
  const [height, power] =
    light.type === "spot" ? [ceiling * M - 0.2, 5]
    : light.type === "wall" ? [1.75, 4]
    : light.type === "bollard" ? [floor + 0.55, 2.2]
    : [floor + 0.35, 5];
  return { body: result, lamp: { position: new THREE.Vector3(light.x * M, height, light.y * M), power } };
}
