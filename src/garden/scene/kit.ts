/** Small helpers for the scene. The scene is in metres, the plan in cm. */
import * as THREE from "three";
import type { Point } from "../gardenData.ts";
import type { Textures } from "./textures.ts";

/** Metres for each plan unit. */
export const M = 0.01;

export interface MaterialOptions {
  map?: THREE.Texture;
  side?: THREE.Side;
  opacity?: number;
  emissive?: THREE.ColorRepresentation;
  /** How matt the surface is, 0 to 1. */
  roughness?: number;
  metalness?: number;
}

/** Shares materials, so that equal parts merge into one draw call. */
export class Kit {
  readonly textures: Textures;
  #materials = new Map<string, THREE.Material>();
  #owned: { dispose(): void }[] = [];

  constructor(textures: Textures) {
    this.textures = textures;
  }

  material(color: THREE.ColorRepresentation, options: MaterialOptions = {}): THREE.MeshStandardMaterial {
    const { map = null, side = THREE.FrontSide, opacity = 1, emissive = 0, roughness = 0.85, metalness = 0 } = options;
    const hex = new THREE.Color(color).getHexString();
    const glow = new THREE.Color(emissive).getHex();
    const key = [hex, map?.uuid, side, opacity, glow, roughness, metalness].join("|");
    let material = this.#materials.get(key) as THREE.MeshStandardMaterial | undefined;
    if (!material) {
      material = new THREE.MeshStandardMaterial({
        color,
        map,
        side,
        opacity,
        transparent: opacity < 1,
        depthWrite: opacity >= 1,
        emissive,
        roughness,
        metalness,
      });
      this.#materials.set(key, material);
    }
    return material;
  }

  /** Frees a texture or material together with the kit. */
  own<T extends { dispose(): void }>(resource: T): T {
    this.#owned.push(resource);
    return resource;
  }

  dispose(): void {
    for (const resource of [...this.#materials.values(), ...this.#owned]) resource.dispose();
    this.#materials.clear();
    this.#owned = [];
  }
}

/** Multiplies the texture coordinates, so that one texture serves all repeats. */
export function scaleUv<T extends THREE.BufferGeometry>(geometry: T, u: number, v = u): T {
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  return geometry;
}

export function mesh(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const result = new THREE.Mesh(geometry, material);
  result.position.set(x, y, z);
  return result;
}

export function box(w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  return mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
}

export function cylinder(
  top: number,
  bottom: number,
  height: number,
  material: THREE.Material,
  x = 0,
  y = 0,
  z = 0,
  segments = 12,
): THREE.Mesh {
  return mesh(new THREE.CylinderGeometry(top, bottom, height, segments), material, x, y, z);
}

export type Vector = [number, number, number];

/** A thin bar from one point to another. */
export function rod(from: Vector, to: Vector, radius: number, material: THREE.Material, segments = 6): THREE.Mesh {
  const direction = new THREE.Vector3(...to).sub(new THREE.Vector3(...from));
  const result = cylinder(radius, radius, direction.length(), material, 0, 0, 0, segments);
  result.position.set(...from).addScaledVector(direction, 0.5);
  result.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
  return result;
}

export function group(...children: THREE.Object3D[]): THREE.Group {
  const result = new THREE.Group();
  if (children.length > 0) result.add(...children);
  return result;
}

/** An outline of the plan as a shape that lies flat after `rotateX(-PI / 2)`. */
export function shapeOf(outline: readonly Point[], hole?: readonly Point[]): THREE.Shape {
  const toVector = ([x, y]: Point): THREE.Vector2 => new THREE.Vector2(x * M, -y * M);
  const shape = new THREE.Shape(outline.map(toVector));
  if (hole) shape.holes.push(new THREE.Path(hole.map(toVector)));
  return shape;
}

/** A flat face with the outline, at height `y`. It faces up, or down. */
export function sheet(outline: readonly Point[], y: number, material: THREE.Material, down = false): THREE.Mesh {
  const geometry = new THREE.ShapeGeometry(shapeOf(outline)).rotateX(-Math.PI / 2);
  if (down) {
    const index = geometry.getIndex()!.array;
    for (let i = 0; i < index.length; i += 3) {
      const swap = index[i + 1]!;
      index[i + 1] = index[i + 2]!;
      index[i + 2] = swap;
    }
    const normal = geometry.getAttribute("normal");
    for (let i = 0; i < normal.count; i++) normal.setY(i, -1);
  }
  return mesh(geometry, material, 0, y, 0);
}

/** A solid with the outline, from `bottom` to `top`. A hole makes a ring. */
export function prism(
  outline: readonly Point[],
  bottom: number,
  top: number,
  material: THREE.Material | THREE.Material[],
  hole?: readonly Point[],
): THREE.Mesh {
  const geometry = new THREE.ExtrudeGeometry(shapeOf(outline, hole), { depth: top - bottom, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2).translate(0, bottom, 0);
  return new THREE.Mesh(geometry, material);
}
