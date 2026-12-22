/**
 * The ground: terrain with painted surfaces (lawn, soil, gravel, paving), grass
 * blades on the lawn, and the land around the plot.
 */
import * as THREE from "three";
import type { Point } from "../gardenData.ts";
import { boundsOf, centreOf, distanceToOutline, isInside, seededRandom, smoothStep } from "../geometry.ts";
import type { Paint } from "../roomGround.ts";
import type { Height } from "../terrain.ts";
import { group, M, type Kit } from "./kit.ts";
import type { Wind } from "./perennials.ts";

/** Areas paint the ground in this order, so later areas cover earlier ones. */
export interface PaintedArea {
  outline: Point[];
  /** "built" is the floor below a building or a slab. */
  paint: Paint | "built";
}

export interface GroundInput {
  boundary: Point[];
  height: Height;
  areas: PaintedArea[];
  /** The side of the plot at the street, or null without a street. */
  streetEdge: number | null;
  /** Invented hills around the plot. */
  hills: boolean;
  month: number;
  /** Fewer grass blades for a phone. */
  blades: number;
  wind: Wind;
}

export interface Ground {
  group: THREE.Group;
  /** Moves the grass blades with the camera. */
  follow(camera: THREE.Vector3): void;
  /** Draws fewer grass blades. */
  setBlades(count: number): void;
}

/** Margin of the detailed grid around the plot, in cm. */
const MARGIN = 600;
const MAX_CELLS = 30_000;
const MASK_PIXELS_PER_METRE = 40;
const BLADE_RADIUS = 11;

const CHANNELS = ["mulch", "gravel", "crushedStone", "paving", "slabs", "concrete", "terraceTiles", "built"] as const;

/** Lawn and meadow colour for each month. */
const LAWN = ["#5d6236", "#5d6236", "#5d7034", "#5f7f33", "#5e8231", "#617f32",
  "#697e35", "#707d37", "#677e36", "#5d7533", "#5c6b35", "#5d6536"];
const MEADOW = ["#746a45", "#746a45", "#6a7242", "#627f39", "#648338", "#71823c",
  "#8b8145", "#917f49", "#7d7a40", "#75723e", "#716b40", "#746a45"];

/** The street runs along this side of the plot. `out` points away from the plot. */
export function streetFrame(boundary: Point[], side: number) {
  const a = boundary[side % boundary.length]!;
  const b = boundary[(side + 1) % boundary.length]!;
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const along: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const normal: Point = [along[1], -along[0]];
  const middle: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const sign = isInside(boundary, middle[0] + normal[0] * 50, middle[1] + normal[1] * 50) ? -1 : 1;
  const out: Point = [normal[0] * sign, normal[1] * sign];
  /** A point `s` cm along the side and `q` cm away from it. */
  const at = (s: number, q: number): Point => [a[0] + along[0] * s + out[0] * q, a[1] + along[1] * s + out[1] * q];
  return { length, along, out, at };
}

export function buildGround(kit: Kit, input: GroundInput): Ground {
  const { boundary, height } = input;
  const plot = boundsOf(boundary);
  const field = {
    x: plot.minX - MARGIN,
    y: plot.minY - MARGIN,
    w: plot.maxX - plot.minX + 2 * MARGIN,
    h: plot.maxY - plot.minY + 2 * MARGIN,
  };
  const cell = Math.max(25, Math.sqrt((field.w * field.h) / MAX_CELLS));
  const nx = Math.ceil(field.w / cell) + 1;
  const ny = Math.ceil(field.h / cell) + 1;

  const heights = new Float32Array(nx * ny);
  const data = new Uint16Array(nx * ny * 4);
  const half = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const x = field.x + (i * field.w) / (nx - 1);
      const y = field.y + (j * field.h) / (ny - 1);
      const k = j * nx + i;
      heights[k] = height(x, y) * M;
      data[k * 4] = half(heights[k]!);
      // 0 on the plot, 1 in the meadow around it.
      data[k * 4 + 1] = half(isInside(boundary, x, y) ? 0 : Math.min(1, distanceToOutline(boundary, x, y) / 40));
      data[k * 4 + 3] = half(1);
    }
  }
  const heightTexture = kit.own(new THREE.DataTexture(data, nx, ny, THREE.RGBAFormat, THREE.HalfFloatType));
  heightTexture.minFilter = heightTexture.magFilter = THREE.LinearFilter;
  heightTexture.needsUpdate = true;

  const street = input.streetEdge === null ? null : streetFrame(boundary, input.streetEdge);
  const areas = [...input.areas];
  if (street) {
    const { at, length } = street;
    areas.push({ outline: [at(-6000, 6), at(length + 6000, 6), at(length + 6000, 590), at(-6000, 590)], paint: "built" });
  }
  const masks = paintMasks(kit, field, areas);
  // The joints of the slabs start at a corner of the first slab area.
  const slabs = areas.find((area) => area.paint === "slabs")?.outline;
  const corner = slabs ? boundsOf(slabs) : null;

  const month = Math.min(12, Math.max(1, Math.round(input.month))) - 1;
  const lawnColor = { value: new THREE.Color(LAWN[month]!) };
  const meadowColor = { value: new THREE.Color(MEADOW[month]!) };
  const shared = {
    uHeight: { value: heightTexture },
    uMask0: { value: masks[0] },
    uMask1: { value: masks[1] },
    uMask2: { value: masks[2] },
    uTint: { value: masks[3] },
    uField: { value: new THREE.Vector4(field.x * M, field.y * M, field.w * M, field.h * M) },
    uLawn: lawnColor,
    uMeadow: meadowColor,
    uSlabAt: { value: new THREE.Vector2((corner?.minX ?? 0) * M, (corner?.minY ?? 0) * M) },
  };

  const material = groundMaterial(kit, shared);
  const result = group();

  const plane = new THREE.PlaneGeometry(1, 1, nx - 1, ny - 1);
  const position = plane.getAttribute("position");
  for (let k = 0; k < position.count; k++) {
    const i = k % nx;
    const j = Math.floor(k / nx);
    position.setXYZ(k, (field.x + (i * field.w) / (nx - 1)) * M, heights[k]!, (field.y + (j * field.h) / (ny - 1)) * M);
  }
  plane.computeVertexNormals();
  plane.computeBoundingSphere();
  result.add(new THREE.Mesh(plane, material));
  result.add(new THREE.Mesh(surroundingLand(boundary, height, field, input.hills), material));
  if (street) result.add(...streetBands(kit, street, height));

  const blades = grassBlades(kit, shared, input.blades, input.wind);
  result.add(blades.mesh);
  return {
    group: result,
    follow: (camera) => blades.camera.value.copy(camera),
    setBlades: (count) => {
      blades.geometry.instanceCount = Math.min(count, input.blades);
    },
  };
}

/** One channel of a mask for each surface, and a colour layer for other floors. */
function paintMasks(
  kit: Kit,
  field: { x: number; y: number; w: number; h: number },
  areas: PaintedArea[],
): THREE.Texture[] {
  const scale = Math.min(MASK_PIXELS_PER_METRE / 100, 2048 / field.w, 2048 / field.h);
  const contexts = [0, 1, 2, 3].map((index) => {
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(field.w * scale);
    canvas.height = Math.ceil(field.h * scale);
    const context = canvas.getContext("2d")!;
    if (index < 3) {
      context.fillStyle = "#000";
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.setTransform(canvas.width / field.w, 0, 0, canvas.height / field.h,
      (-field.x * canvas.width) / field.w, (-field.y * canvas.height) / field.h);
    return context;
  });
  for (const { outline, paint } of areas) {
    const channel = typeof paint === "string" ? CHANNELS.indexOf(paint as (typeof CHANNELS)[number]) : -1;
    contexts.forEach((context, index) => {
      context.beginPath();
      for (const [x, y] of outline) context.lineTo(x, y);
      context.closePath();
      if (index < 3) {
        const own = Math.floor(channel / 3) === index && channel >= 0;
        context.fillStyle = own ? ["#f00", "#0f0", "#00f"][channel % 3]! : "#000";
      } else if (typeof paint === "object") {
        context.globalCompositeOperation = "source-over";
        context.fillStyle = `#${paint.color.toString(16).padStart(6, "0").slice(-6)}`;
      } else {
        context.globalCompositeOperation = "destination-out";
        context.fillStyle = "#000";
      }
      context.fill();
    });
  }
  return contexts.map((context, index) => {
    const texture = kit.own(new THREE.CanvasTexture(context.canvas));
    texture.flipY = false;
    texture.anisotropy = 4;
    texture.colorSpace = index === 3 ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return texture;
  });
}

type Shared = Record<string, { value: unknown }>;

function groundMaterial(kit: Kit, shared: Shared): THREE.Material {
  const material = kit.own(new THREE.MeshStandardMaterial({ roughness: 1 }));
  const { textures } = kit;
  const uniforms = {
    ...shared,
    tLawn: { value: textures.lawn },
    tMulch: { value: textures.mulch },
    tGravel: { value: textures.gravel },
    tCrushed: { value: textures.crushedStone },
    tPaving: { value: textures.paving },
    tSlabs: { value: textures.slabs },
    tConcrete: { value: textures.concrete },
    tTiles: { value: textures.terraceTiles },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAt;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vAt;
        uniform sampler2D uHeight, uMask0, uMask1, uMask2, uTint;
        uniform sampler2D tLawn, tMulch, tGravel, tCrushed, tPaving, tSlabs, tConcrete, tTiles;
        uniform vec4 uField;
        uniform vec3 uLawn, uMeadow;
        uniform vec2 uSlabAt;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }`,
      )
      .replace(
        "#include <map_fragment>",
        `vec2 w = vAt.xz;
        vec2 at = (w - uField.xy) / uField.zw;
        bool inField = at.x > 0.0 && at.y > 0.0 && at.x < 1.0 && at.y < 1.0;
        float wild = inField ? texture2D(uHeight, at).g : 1.0;
        // Two scales of blades, turned against each other, hide the repeat.
        float blade = texture2D(tLawn, w * 0.55).r * 0.6 + texture2D(tLawn, mat2(0.8, 0.6, -0.6, 0.8) * w * 0.17).r * 0.4;
        float grain = clamp(blade / 0.11, 0.0, 1.6) / 1.6;
        float patchy = noise(w * 0.35) * 0.6 + noise(w * 1.7) * 0.4;
        vec3 lawn = uLawn * mix(0.82, 1.1, patchy) * mix(0.78, 1.18, grain);
        vec3 meadow = uMeadow * mix(0.72, 1.18, noise(w * 0.12) * 0.6 + noise(w * 0.6) * 0.4) * mix(0.84, 1.1, grain);
        vec3 ground = mix(lawn, meadow, wild);
        if (inField) {
          vec4 tint = texture2D(uTint, at);
          ground = mix(ground, tint.rgb * mix(0.88, 1.1, noise(w * 9.0)), tint.a);
          vec3 a = texture2D(uMask0, at).rgb, b = texture2D(uMask1, at).rgb, c = texture2D(uMask2, at).rgb;
          float total = a.r + a.g + a.b + b.r + b.g + b.b + c.r + c.g;
          if (total > 0.01) {
            vec3 cover = a.r * texture2D(tMulch, w * 0.9).rgb * 1.2
              + a.g * texture2D(tGravel, w * 0.8).rgb * 1.35
              + a.b * texture2D(tCrushed, w * 0.7).rgb * 1.9
              + b.r * texture2D(tPaving, w * 0.5555).rgb
              + b.g * texture2D(tSlabs, (w - uSlabAt) * 0.8333).rgb
              + (b.b + c.g) * texture2D(tConcrete, w * 0.3).rgb
              + c.r * texture2D(tTiles, w * 0.8333).rgb;
            ground = mix(ground, cover / total, clamp(total, 0.0, 1.0));
          }
        }
        diffuseColor.rgb *= ground;`,
      );
  };
  material.customProgramCacheKey = () => "garden-ground";
  return material;
}

/** Rings from under the detailed grid to the horizon. */
function surroundingLand(
  boundary: Point[],
  height: Height,
  field: { x: number; y: number; w: number; h: number },
  hills: boolean,
): THREE.BufferGeometry {
  const radii = [0, 6, 12, 16, 20, 23, 26, 29, 32, 36, 42, 50, 62, 80, 105, 140, 190, 260, 340, 440, 560, 700];
  const around = 96;
  const [cx, cy] = centreOf(boundary);
  const positions: number[] = [];
  const indices: number[] = [];
  for (const r of radii) {
    for (let i = 0; i <= around; i++) {
      const a = (i / around) * Math.PI * 2;
      const x = cx * M + r * Math.cos(a);
      const z = cy * M + r * Math.sin(a);
      const X = x / M;
      const Y = z / M;
      const under = X > field.x + 500 && X < field.x + field.w - 500 && Y > field.y + 500 && Y < field.y + field.h - 500;
      positions.push(x, height(X, Y) * M - (under ? 2 : 0.05) + (hills ? hillHeight(a, r) : 0), z);
    }
  }
  for (let j = 0; j + 1 < radii.length; j++) {
    for (let i = 0; i < around; i++) {
      const a = j * (around + 1) + i;
      const b = a + around + 1;
      indices.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** Height in metres of the far hills, `r` metres from the plot in direction `a`. */
export function hillHeight(a: number, r: number): number {
  return smoothStep(170, 620, r) * (26 + 16 * Math.sin(a * 2 + 1) + 11 * Math.sin(a * 5 + 2) + 6 * Math.sin(a * 11));
}

/** The road with its two kerbs. */
function streetBands(kit: Kit, street: ReturnType<typeof streetFrame>, height: Height): THREE.Mesh[] {
  const band = (from: number, to: number, lift: number, color: string, repeat: number): THREE.Mesh => {
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const steps = 80;
    for (let i = 0; i <= steps; i++) {
      const s = -6000 + ((street.length + 12000) * i) / steps;
      for (const q of [from, to]) {
        const [x, y] = street.at(s, q);
        positions.push(x * M, height(x, y) * M + lift, y * M);
        uvs.push(s * M * repeat, q * M * repeat);
      }
      const k = i * 2;
      if (i < steps) indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, kit.material(color, { map: kit.textures.concrete, side: THREE.DoubleSide }));
  };
  return [
    band(22, 580, 0.05, "#6c6d70", 0.25),
    band(4, 24, 0.075, "#cfccc4", 0.5),
    band(578, 598, 0.075, "#cfccc4", 0.5),
  ];
}

/** A carpet of single blades around the camera, on the lawn only. */
function grassBlades(kit: Kit, shared: Shared, count: number, wind: Wind) {
  const radius = BLADE_RADIUS;
  const geometry = kit.own(new THREE.InstancedBufferGeometry());
  geometry.setAttribute("position",
    new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.32, 0.55, 0, 0.32, 0.55, 0, 0, 1, 0], 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(Array(5).fill([0, 1, 0]).flat(), 3));
  geometry.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
  const random = seededRandom(11);
  const places = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    places.set([random() * 2 * radius, random() * 2 * radius, random(), random()], i * 4);
  }
  geometry.setAttribute("aBlade", new THREE.InstancedBufferAttribute(places, 4));
  geometry.instanceCount = count;

  const camera = { value: new THREE.Vector3() };
  const material = kit.own(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }));
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { uCamera: camera, uTime: wind });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec4 aBlade;
        varying vec3 vColor2;
        uniform sampler2D uHeight, uMask0, uMask1, uMask2, uTint;
        uniform vec4 uField;
        uniform vec3 uCamera, uLawn;
        uniform float uTime;`,
      )
      .replace(
        "#include <begin_vertex>",
        `float R = ${radius.toFixed(1)};
        vec2 b = mod(aBlade.xy - uCamera.xz, 2.0 * R) - R + uCamera.xz;
        vec2 at = (b - uField.xy) / uField.zw;
        vec4 ground = texture2D(uHeight, at);
        vec3 covered = texture2D(uMask0, at).rgb + texture2D(uMask1, at).rgb + texture2D(uMask2, at).rgb;
        float free = 1.0 - clamp((dot(covered, vec3(1.0)) + texture2D(uTint, at).a) * 1.6, 0.0, 1.0);
        if (at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0 || ground.g > 0.05) free = 0.0;
        float near = 1.0 - smoothstep(R * 0.55, R, distance(b, uCamera.xz));
        float tall = (0.035 + 0.035 * aBlade.z) * step(0.5, free) * near;
        float wide = 0.008 * (1.0 + distance(b, uCamera.xz) * 0.22) * step(0.001, tall);
        float turn = aBlade.w * 6.283;
        vec2 across = vec2(cos(turn), sin(turn));
        vec2 lean = vec2(cos(turn * 7.0), sin(turn * 5.0)) * (0.25 + 0.5 * aBlade.z);
        float sway = sin(uTime * 1.6 + b.x * 0.7 + b.y * 0.5) * 0.12 + sin(uTime * 3.1 + b.x * 2.1) * 0.05;
        vec3 transformed = vec3(
          b.x + across.x * position.x * wide + (lean.x + sway) * tall * position.y * position.y,
          ground.r + tall * position.y - 0.004,
          b.y + across.y * position.x * wide + (lean.y + sway * 0.6) * tall * position.y * position.y);
        vColor2 = uLawn * mix(0.6, 1.3, position.y) * mix(0.86, 1.14, aBlade.z);
        vColor2 = mix(vColor2, vColor2 * vec3(1.25, 1.1, 0.7), step(0.88, aBlade.w) * 0.45);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vColor2;")
      .replace("#include <map_fragment>", "diffuseColor.rgb = vColor2;")
      .replace(
        "#include <normal_fragment_begin>",
        "float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;",
      );
  };
  material.customProgramCacheKey = () => "garden-blades";
  const blades = new THREE.Mesh(geometry, material);
  blades.frustumCulled = false;
  return { mesh: blades, camera, geometry };
}
