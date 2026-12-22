/**
 * Merges the static meshes below an object by look. Materials that differ only
 * in their colour become one material with vertex colours. So a phone draws the
 * scene with few draw calls.
 */
import * as THREE from "three";

type Mergeable = THREE.Material & {
  color: THREE.Color;
  roughness?: number;
  metalness?: number;
  map?: THREE.Texture | null;
  emissive?: THREE.Color;
};

export interface Merged {
  group: THREE.Group;
  /** Frees the new geometries and materials, not the textures. */
  dispose(): void;
}

export function mergeByLook(roots: THREE.Object3D[]): Merged {
  const batches = new Map<string, { material: Mergeable; parts: THREE.Mesh[] }>();
  for (const root of roots) {
    root.updateWorldMatrix(true, true);
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || object instanceof THREE.InstancedMesh) return;
      const materials = object.material as Mergeable | Mergeable[];
      const list = Array.isArray(materials) ? materials : [materials];
      list.forEach((material, index) => {
        const key = [
          material.type,
          material.map?.uuid,
          material.side,
          material.opacity,
          material.transparent,
          material.alphaTest,
          material.depthWrite,
          material.emissive?.getHex(),
          material.roughness,
          material.metalness,
        ].join("|");
        let batch = batches.get(key);
        if (!batch) batches.set(key, (batch = { material, parts: [] }));
        const part = Array.isArray(materials) ? subset(object, index) : object;
        if (part) batch.parts.push(part);
        if (part) part.userData["color"] = material.color;
      });
    });
  }

  const group = new THREE.Group();
  const owned: { dispose(): void }[] = [];
  for (const { material, parts } of batches.values()) {
    const merged = concat(parts, Boolean(material.map));
    if (!merged) continue;
    const look = material.clone() as Mergeable;
    look.color.set(0xffffff);
    look.vertexColors = true;
    owned.push(merged, look);
    group.add(new THREE.Mesh(merged, look));
  }
  return { group, dispose: () => owned.forEach((resource) => resource.dispose()) };
}

/** The faces of one material of a mesh with several materials. */
function subset(source: THREE.Mesh, materialIndex: number): THREE.Mesh | null {
  const full = source.geometry.index ? source.geometry.toNonIndexed() : source.geometry;
  const ranges = source.geometry.groups.filter((range) => range.materialIndex === materialIndex);
  if (ranges.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(full.attributes)) {
    const { array, itemSize } = attribute as THREE.BufferAttribute;
    const values: number[] = [];
    for (const { start, count } of ranges) {
      for (let i = start * itemSize; i < (start + count) * itemSize; i++) values.push(array[i]!);
    }
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(values, itemSize));
  }
  const part = new THREE.Mesh(geometry);
  part.matrixWorld.copy(source.matrixWorld);
  return part;
}

function concat(parts: THREE.Mesh[], textured: boolean): THREE.BufferGeometry | null {
  const count = parts.reduce((sum, { geometry }) => {
    return sum + (geometry.index ? geometry.index.count : geometry.getAttribute("position").count);
  }, 0);
  if (count === 0) return null;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  const uv = textured ? new Float32Array(count * 2) : null;
  const point = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();
  let offset = 0;
  for (const part of parts) {
    const { geometry, matrixWorld } = part;
    const tint = part.userData["color"] as THREE.Color;
    const index = geometry.index;
    const positions = geometry.getAttribute("position");
    const normals = geometry.getAttribute("normal");
    const colors = geometry.getAttribute("color");
    const uvs = geometry.getAttribute("uv");
    normalMatrix.getNormalMatrix(matrixWorld);
    // A mirrored transform turns the faces inside out. Swap two corners.
    const mirrored = matrixWorld.determinant() < 0;
    const size = index ? index.count : positions.count;
    for (let i = 0; i < size; i++) {
      const corner = mirrored && i % 3 !== 0 ? i + (i % 3 === 1 ? 1 : -1) : i;
      const v = index ? index.getX(corner) : corner;
      point.fromBufferAttribute(positions, v).applyMatrix4(matrixWorld).toArray(position, offset * 3);
      if (normals) point.fromBufferAttribute(normals, v).applyMatrix3(normalMatrix).normalize().toArray(normal, offset * 3);
      color[offset * 3] = tint.r * (colors ? colors.getX(v) : 1);
      color[offset * 3 + 1] = tint.g * (colors ? colors.getY(v) : 1);
      color[offset * 3 + 2] = tint.b * (colors ? colors.getZ(v) : 1);
      if (uv && uvs) {
        uv[offset * 2] = uvs.getX(v);
        uv[offset * 2 + 1] = uvs.getY(v);
      }
      offset++;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(color, 3));
  if (uv) geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geometry;
}
