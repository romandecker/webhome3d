/** Low plants: the shapes of the perennial forms in each month. */
import * as THREE from "three";
import { hashText, seededRandom } from "../geometry.ts";
import { perennialLook, type FullPlant } from "../plants.ts";
import { M } from "./kit.ts";

/** Collects coloured faces. */
class Builder {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly colors: number[] = [];
  readonly indices: number[] = [];

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: THREE.Color): number {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.colors.push(c.r, c.g, c.b);
    return this.positions.length / 3 - 1;
  }

  /** A leaf or blade from a point, in the direction `angle`, that bends outwards. */
  leaf(
    x: number,
    y: number,
    z: number,
    angle: number,
    length: number,
    width: number,
    tilt: number,
    bend: number,
    base: THREE.Color,
    tip: THREE.Color,
    segments = 3,
    shape: "blade" | "oval" = "blade",
  ): [number, number, number] {
    const dx = Math.cos(angle);
    const dz = Math.sin(angle);
    const sx = -dz;
    const sz = dx;
    let [px, py, pz, lean, last] = [x, y, z, tilt, 0];
    for (let k = 0; k <= segments; k++) {
      const t = k / segments;
      const half =
        (width * (shape === "blade" ? 1 - t * 0.92 : Math.sin(Math.PI * Math.min(0.98, 0.12 + t * 0.86)) ** 0.75)) / 2;
      const c = base.clone().lerp(tip, t);
      const i = this.vertex(px - sx * half, py, pz - sz * half, dx * -0.1 - sx * 0.25, 0.75, dz * -0.1 - sz * 0.25, c);
      this.vertex(px + sx * half, py, pz + sz * half, sx * 0.25, 0.75, sz * 0.25, c);
      if (k) this.indices.push(last, last + 1, i, last + 1, i + 1, i);
      last = i;
      const step = length / segments;
      px += dx * Math.sin(lean) * step;
      pz += dz * Math.sin(lean) * step;
      py += Math.cos(lean) * step;
      lean += bend / segments;
    }
    return [px, py, pz];
  }

  /** A spindle, for flower candles and buds. */
  spindle(
    x: number,
    y: number,
    z: number,
    dx: number,
    dy: number,
    dz: number,
    length: number,
    radius: number,
    c: THREE.Color,
    segments = 4,
  ): void {
    const ring: number[] = [];
    for (let k = 0; k < 3; k++) {
      const t = [0, 0.35, 1][k]!;
      const r = [0.5, 1, 0.15][k]! * radius;
      const shade = c.clone().multiplyScalar([0.8, 1, 1.12][k]!);
      for (let s = 0; s < segments; s++) {
        const a = (s / segments) * Math.PI * 2 + k;
        ring.push(
          this.vertex(
            x + dx * length * t + Math.cos(a) * r,
            y + dy * length * t,
            z + dz * length * t + Math.sin(a) * r,
            Math.cos(a),
            0.5,
            Math.sin(a),
            shade,
          ),
        );
      }
    }
    for (let k = 0; k < 2; k++) {
      for (let s = 0; s < segments; s++) {
        const p = k * segments + s;
        const q = k * segments + ((s + 1) % segments);
        this.indices.push(ring[p]!, ring[p + segments]!, ring[q]!, ring[q]!, ring[p + segments]!, ring[q + segments]!);
      }
    }
  }

  /** A flat flower head. */
  umbel(x: number, y: number, z: number, radius: number, c: THREE.Color, random: () => number): void {
    const centre = this.vertex(x, y + radius * 0.3, z, 0, 1, 0, c.clone().multiplyScalar(1.12));
    const points = 9;
    const rim: number[] = [];
    for (let s = 0; s < points; s++) {
      const a = (s / points) * Math.PI * 2;
      const r = radius * (0.85 + 0.3 * random());
      const shade = c.clone().multiplyScalar(0.72 + 0.3 * random());
      rim.push(this.vertex(x + Math.cos(a) * r, y, z + Math.sin(a) * r, Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5, shade));
    }
    for (let s = 0; s < points; s++) this.indices.push(centre, rim[(s + 1) % points]!, rim[s]!);
  }

  /** Five petals. */
  flower(x: number, y: number, z: number, radius: number, c: THREE.Color, heart: THREE.Color): void {
    const centre = this.vertex(x, y + radius * 0.12, z, 0, 1, 0, heart);
    for (let s = 0; s < 5; s++) {
      const w = (s / 5) * Math.PI * 2;
      const at = (a: number, r: number, lift: number): number =>
        this.vertex(x + Math.cos(a) * r, y + lift, z + Math.sin(a) * r, 0, 1, 0, c);
      const a = at(w - 0.5, radius * 0.8, 0);
      const b = at(w, radius, radius * 0.1);
      const d = at(w + 0.5, radius * 0.8, 0);
      this.indices.push(centre, b, a, centre, d, b);
    }
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    return geometry;
  }
}

/** The shape of one plant, around the origin. */
export function perennialGeometry(name: string, plant: FullPlant, month: number): THREE.BufferGeometry {
  const builder = new Builder();
  const random = seededRandom(hashText(name));
  const fullHeight = plant.height * M;
  const spread = (plant.width * M) / 2;
  const look = perennialLook(plant, month);
  const height = fullHeight * look.growth;
  const leaves = new THREE.Color(look.leafColor.from).lerp(new THREE.Color(look.leafColor.to), look.leafColor.mix);
  const dark = leaves.clone().multiplyScalar(0.55);
  const light = leaves.clone().multiplyScalar(1.15);
  const bloom = look.flowerColor ? new THREE.Color(look.flowerColor) : null;
  const turn = (): number => random() * Math.PI * 2;
  const between = (from: number, to: number): number => from + (to - from) * random();

  if (plant.form === "spike") {
    for (let i = 0; i < 70; i++) {
      const a = turn();
      const r = spread * 0.35 * Math.sqrt(random());
      builder.leaf(Math.cos(a) * r, 0, Math.sin(a) * r, a + between(-0.5, 0.5), height * between(0.35, 0.7),
        0.012 + 0.02 * random(), between(0.1, 0.85), 0.5, dark, light, 2, "oval");
    }
    for (let i = 0; i < 30; i++) {
      const a = turn();
      const r = spread * 0.4 * random();
      const length = height * between(0.75, 1);
      const tilt = between(0.05, 0.42);
      const [x, y, z] = builder.leaf(Math.cos(a) * r, 0, Math.sin(a) * r, a, length * 0.66, 0.007, tilt, 0.06, dark, leaves, 2);
      const dx = Math.cos(a) * Math.sin(tilt);
      const dz = Math.sin(a) * Math.sin(tilt);
      const dy = Math.cos(tilt);
      const color = bloom ?? (look.autumn ? new THREE.Color("#8b7350") : leaves);
      for (let k = 0; k < 5; k++) {
        const step = length * 0.075 * k;
        builder.spindle(x + dx * step, y + dy * step, z + dz * step, dx, dy, dz, length * 0.085,
          0.011 * (1.15 - k * 0.13) + 0.003 * random(), color.clone().multiplyScalar(between(0.8, 1.18)));
      }
    }
  } else if (plant.form === "grass") {
    const blades = fullHeight > 0.5 ? 230 : 130;
    for (let i = 0; i < blades; i++) {
      const a = turn();
      const r = spread * 0.22 * Math.sqrt(random());
      builder.leaf(Math.cos(a) * r, 0, Math.sin(a) * r, a + between(-0.3, 0.3), height * between(0.75, 1.25),
        0.006 + fullHeight * 0.006, between(0.08, 0.55), between(0.7, 1.7), dark, light, 4);
    }
    if (plant.flowerColor && (bloom || look.dormant)) {
      for (let i = 0; i < 24; i++) {
        const a = turn();
        const tilt = between(0.05, 0.5);
        const [x, y, z] = builder.leaf(0, 0, 0, a, height * between(0.95, 1.15), 0.005, tilt, 0.35, dark, leaves, 3);
        builder.spindle(x, y, z, Math.cos(a) * 0.55, 0.8, Math.sin(a) * 0.55, fullHeight * 0.16, fullHeight * 0.018,
          new THREE.Color(plant.flowerColor).multiplyScalar(between(0.85, 1.15)), 5);
      }
    }
  } else if (plant.form === "umbel") {
    for (let i = 0; i < 24; i++) {
      const a = turn();
      const r = spread * 0.3 * random();
      const length = height * between(0.7, 0.98);
      const tilt = between(0.03, 0.4);
      const [x, y, z] = builder.leaf(Math.cos(a) * r, 0, Math.sin(a) * r, a, length, 0.012, tilt, 0.1, dark, leaves, 2);
      for (let k = 0; k < 7; k++) {
        const t = 0.15 + k * 0.11;
        const out = r + Math.sin(tilt) * length * t;
        builder.leaf(Math.cos(a) * out, length * t * Math.cos(tilt), Math.sin(a) * out, k * 2.4 + i,
          0.07, 0.035, 1, 0.5, dark, light, 2, "oval");
      }
      if (!look.dormant && !look.earlySpring) {
        const color = bloom ?? (look.autumn ? new THREE.Color("#7d4a35") : light);
        builder.umbel(x, y, z, between(0.035, 0.06), color.clone().multiplyScalar(between(0.85, 1.1)), random);
      }
    }
  } else if (plant.form === "cushion") {
    const leafCount = spread > 0.24 ? 260 : 200;
    for (let i = 0; i < leafCount; i++) {
      const a = turn();
      const q = Math.sqrt(random());
      const y = height * Math.sqrt(Math.max(0, 1 - q * q)) * between(0.55, 0.95);
      const size = Math.max(0.02, fullHeight * 0.22);
      builder.leaf(Math.cos(a) * spread * q, y * 0.8, Math.sin(a) * spread * q, turn(), size, size * 0.85,
        between(0.7, 1.4), 0.4, dark, light, 2, "oval");
    }
    if (bloom) {
      for (let i = 0; i < 46; i++) {
        const a = turn();
        const q = Math.sqrt(random()) * 0.95;
        const y = height * Math.sqrt(1 - q * q);
        builder.flower(Math.cos(a) * spread * q, y + 0.015, Math.sin(a) * spread * q, fullHeight > 0.2 ? 0.02 : 0.009,
          bloom.clone().multiplyScalar(between(0.85, 1.15)), new THREE.Color("#f3ead0"));
      }
    }
  } else if (plant.form === "foliage") {
    for (let i = 0; i < 38; i++) {
      const a = i * 2.4;
      const r = spread * 0.12;
      const level = between(0.45, 1);
      builder.leaf(Math.cos(a) * r, height * level * 0.25, Math.sin(a) * r, a, spread * between(0.75, 1.05),
        spread * between(0.42, 0.6), 0.25 + (1 - level) * 0.9, 1.35, dark, light, 4, "oval");
    }
    if (bloom) {
      for (let i = 0; i < 9; i++) {
        const [x, y, z] = builder.leaf(0, 0, 0, turn(), height * 1.35, 0.006, between(0.05, 0.35), 0.15, dark, leaves, 2);
        for (let k = 0; k < 6; k++) {
          builder.spindle(x + between(-0.02, 0.02), y - k * 0.03, z + between(-0.02, 0.02), 0, 1, 0, 0.022, 0.011, bloom);
        }
      }
    }
  } else if (plant.form === "fern") {
    for (let i = 0; i < 15; i++) {
      const a = i * 2.4 + between(0, 0.4);
      let [x, y, z] = [0, 0, 0];
      let tilt = between(0.15, 0.6);
      const length = height * between(1, 1.3);
      for (let k = 0; k < 15; k++) {
        const t = k / 15;
        const width = spread * 0.5 * Math.sin(Math.PI * (0.15 + t * 0.83));
        for (const side of [-1, 1]) {
          builder.leaf(x, y, z, a + side * 1.35, width, length * 0.06, 1.45, 0.35, dark, light, 2);
        }
        x += (Math.cos(a) * Math.sin(tilt) * length) / 15;
        z += (Math.sin(a) * Math.sin(tilt) * length) / 15;
        y += (Math.cos(tilt) * length) / 15;
        tilt += 0.085;
      }
    }
  }
  return builder.geometry();
}

/** Time in seconds for the sway of plants and grass. It stands still with reduced motion. */
export interface Wind {
  value: number;
}

/**
 * Both sides of a leaf take the light of its normal. A flipped normal would
 * make the back side of each leaf dark.
 */
export function foliageMaterial(
  material: THREE.MeshStandardMaterial,
  wind: Wind,
  strength = 1,
): THREE.MeshStandardMaterial {
  material.side = THREE.DoubleSide;
  material.onBeforeCompile = (shader) => {
    shader.uniforms["uTime"] = wind;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 origin = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #else
          vec3 origin = modelMatrix[3].xyz;
        #endif
        float sway = (sin(uTime * 1.3 + origin.x * 0.8 + origin.z * 0.6 + position.y * 1.5) * 0.6
          + sin(uTime * 2.9 + origin.x * 2.0 + position.x * 2.0) * 0.25)
          * ${(0.05 * strength).toFixed(4)} * max(position.y, 0.0);
        transformed.x += sway;
        transformed.z += sway * 0.6;`,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <normal_fragment_begin>",
      "float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;",
    );
  };
  material.customProgramCacheKey = () => "foliage" + strength;
  return material;
}
