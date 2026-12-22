import { mat3, mat4, vec3 } from "gl-matrix";
import * as THREE from "three";
import {
  Appearance3D,
  Group3D,
  IndexedTriangleArray3D,
  Link3D,
  Shape3D,
  TransformGroup3D,
  type Node3D,
} from "sweethome3dts/scene3d";

export interface ConvertOptions {
  /** Draws every shape opaque. The plan's wall transparency is an editing aid. */
  opaque?: boolean;
}

/** Matt, as most surfaces of a house. */
const ROUGHNESS = 0.85;
/** All triangles that share one material. */
interface Batch {
  material: THREE.Material;
  positions: Float32Array[];
  normals: Float32Array[];
  uvs: Float32Array[];
}

const DEFAULT_PLANE_S = [1, 0, 0, 0];
const DEFAULT_PLANE_T = [0, 1, 0, 0];
const DEFAULT_APPEARANCE = new Appearance3D();

/**
 * Converts the engine's scene nodes to three.js meshes. It follows
 * vendor/sweethome3dts/src/HTMLCanvas3D.js, the engine's own renderer.
 *
 * The scene is static, so the converter bakes each transform into the vertices.
 * It merges all shapes that look the same into one mesh, to keep the number of
 * draw calls low on a phone. Baking also keeps the winding order, so mirrored
 * models cull the same faces as in the engine.
 *
 * Line geometries (outlines, selection boxes) are not converted.
 */
export class SceneConverter {
  #batches = new Map<string, Batch>();
  #textures = new Map<object, THREE.Texture>();
  #onChange: () => void;

  /** `onChange` runs when a late texture image arrives. */
  constructor(onChange: () => void = () => {}) {
    this.#onChange = onChange;
  }

  add(node: Node3D, options: ConvertOptions = {}): void {
    this.#visit(node, mat4.create(), options);
  }

  build(): THREE.Group {
    const group = new THREE.Group();
    for (const batch of this.#batches.values()) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(concat(batch.positions), 3));
      geometry.setAttribute("normal", new THREE.BufferAttribute(concat(batch.normals), 3));
      if (batch.uvs.length > 0) {
        geometry.setAttribute("uv", new THREE.BufferAttribute(concat(batch.uvs), 2));
      }
      group.add(new THREE.Mesh(geometry, batch.material));
    }
    this.#batches.clear();
    return group;
  }

  #visit(node: Node3D, transform: mat4, options: ConvertOptions): void {
    if (node instanceof Group3D) {
      let childTransform = transform;
      if (node instanceof TransformGroup3D) {
        const local = mat4.create();
        node.getTransform(local);
        childTransform = mat4.mul(mat4.create(), transform, local);
      }
      for (const child of node.getChildren()) this.#visit(child, childTransform, options);
    } else if (node instanceof Link3D) {
      this.#visit(node.getSharedGroup(), transform, options);
    } else if (node instanceof Shape3D) {
      const appearance = node.getAppearance() ?? DEFAULT_APPEARANCE;
      if (!appearance.isVisible()) return;
      for (const geometry of node.getGeometries()) {
        if (geometry instanceof IndexedTriangleArray3D) {
          this.#addTriangles(geometry, appearance, transform, options);
        }
      }
    }
  }

  #addTriangles(
    geometry: IndexedTriangleArray3D,
    appearance: Appearance3D,
    transform: mat4,
    options: ConvertOptions,
  ): void {
    const count = geometry.vertexIndices.length;
    const opacity = options.opaque ? 1 : 1 - (appearance.getTransparency() ?? 0);
    if (count === 0 || opacity <= 0) return;

    const image = appearance.getTextureImage() ?? null;
    const hasNormals = (geometry.normals?.length ?? 0) > 0;
    const batch = this.#batchFor(appearance, image, opacity, hasNormals);
    const side = batch.material.side;

    const positions = new Float32Array(count * 3);
    const point = vec3.create();
    for (let i = 0; i < count; i++) {
      vec3.transformMat4(point, geometry.vertices[geometry.vertexIndices[i]!]!, transform);
      positions.set(point, i * 3);
    }

    const normals = new Float32Array(count * 3);
    const normalMatrix = mat3.normalFromMat4(mat3.create(), transform) ?? mat3.create();
    // three.js flips the normals of a BackSide material itself. The engine
    // only flips them when the appearance asks for it.
    const flip = appearance.isBackFaceNormalFlip() !== (side === THREE.BackSide);
    for (let i = 0; i < count; i++) {
      const normal = geometry.normals?.[geometry.normalIndices?.[i] ?? -1];
      if (!normal) continue;
      vec3.transformMat3(point, normal, normalMatrix);
      vec3.normalize(point, point);
      if (flip) vec3.negate(point, point);
      normals.set(point, i * 3);
    }

    batch.positions.push(positions);
    batch.normals.push(normals);
    if (image) batch.uvs.push(textureCoordinates(geometry, appearance));
  }

  #batchFor(
    appearance: Appearance3D,
    image: TextureImage | null,
    opacity: number,
    hasNormals: boolean,
  ): Batch {
    const cullFace = appearance.getCullFace();
    const side =
      cullFace === Appearance3D.CULL_NONE
        ? THREE.DoubleSide
        : cullFace === Appearance3D.CULL_FRONT
          ? THREE.BackSide
          : THREE.FrontSide;
    const illumination = appearance.getIllumination();
    const lit =
      hasNormals && (illumination === undefined || illumination === null || illumination >= 1);
    // As in the engine, a texture replaces the diffuse color.
    const diffuse = image ? undefined : appearance.getDiffuseColor();
    const color = new THREE.Color().setRGB(
      diffuse?.[0] ?? 1,
      diffuse?.[1] ?? 1,
      diffuse?.[2] ?? 1,
      THREE.SRGBColorSpace,
    );
    const texture = image ? this.#textureFor(image) : null;
    const key = [texture?.id, color.getHex(), opacity, side, lit].join("|");

    let batch = this.#batches.get(key);
    if (!batch) {
      const seeThroughImage = image?.transparent === true;
      const parameters = {
        color,
        map: texture,
        side,
        opacity,
        transparent: opacity < 1 || seeThroughImage,
        depthWrite: opacity >= 1,
        // Cuts out foliage and similar images without depth sorting.
        alphaTest: texture ? (seeThroughImage || opacity < 1 ? 0.02 : 0.5) : 0,
      };
      const material = lit
        ? new THREE.MeshStandardMaterial({ ...parameters, roughness: ROUGHNESS })
        : new THREE.MeshBasicMaterial(parameters);
      batch = { material, positions: [], normals: [], uvs: [] };
      this.#batches.set(key, batch);
    }
    return batch;
  }

  #textureFor(image: TextureImage): THREE.Texture {
    let texture = this.#textures.get(image);
    if (texture) return texture;

    texture = new THREE.Texture(image as unknown as HTMLImageElement);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 4;
    this.#textures.set(image, texture);

    if (image.complete && (image.naturalWidth ?? 0) > 0) {
      texture.needsUpdate = true;
    } else {
      const loaded = texture;
      image.addEventListener?.(
        "load",
        () => {
          loaded.needsUpdate = true;
          this.#onChange();
        },
        { once: true },
      );
    }
    return texture;
  }
}

interface TextureImage {
  complete?: boolean;
  naturalWidth?: number;
  naturalHeight?: number;
  /** Set by the engine's TextureManager for images with an alpha channel. */
  transparent?: boolean;
  addEventListener?(type: "load", listener: () => void, options?: { once: boolean }): void;
}

/** Texture coordinates as the engine's vertex shader computes them. */
function textureCoordinates(
  geometry: IndexedTriangleArray3D,
  appearance: Appearance3D,
): Float32Array {
  const generation =
    appearance.getTextureCoordinatesGeneration() ??
    (geometry.hasTextureCoordinates()
      ? null
      : { planeS: DEFAULT_PLANE_S, planeT: DEFAULT_PLANE_T });
  const m: mat3 = appearance.getTextureTransform() ?? mat3.create();
  const uvs = new Float32Array(geometry.vertexIndices.length * 2);
  for (let i = 0; i < geometry.vertexIndices.length; i++) {
    let u: number;
    let v: number;
    if (generation) {
      const [x, y, z] = geometry.vertices[geometry.vertexIndices[i]!]! as unknown as [number, number, number];
      const s = generation.planeS;
      const t = generation.planeT;
      u = x * s[0]! + y * s[1]! + z * s[2]! + s[3]!;
      v = x * t[0]! + y * t[1]! + z * t[2]! + t[3]!;
    } else {
      const uv = geometry.textureCoordinates![geometry.textureCoordinateIndices![i]!]!;
      u = uv[0]!;
      v = uv[1]!;
    }
    uvs[i * 2] = m[0]! * u + m[3]! * v + m[6]!;
    uvs[i * 2 + 1] = m[1]! * u + m[4]! * v + m[7]!;
  }
  return uvs;
}

function concat(parts: Float32Array[]): Float32Array {
  const result = new Float32Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}
