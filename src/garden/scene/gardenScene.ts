/** Everything in the scene that depends on the stage or the month. */
import * as THREE from "three";
import { layoutBed } from "../bedLayout.ts";
import { isInStage, type Point } from "../gardenData.ts";
import { hashText, seededRandom } from "../geometry.ts";
import { plantsOf, type FullPlant } from "../plants.ts";
import { GROUND_FLOOR, type Site, type StageSite } from "../site.ts";
import { buildFence, buildLamp } from "./fences.ts";
import { buildGround, type Ground, type PaintedArea } from "./ground.ts";
import type { Lamp } from "./daylight.ts";
import { buildCanopy, buildChimney, buildRoof, buildSolarPanels, roofTopAt } from "./house.ts";
import { group, M, prism, scaleUv, type Kit } from "./kit.ts";
import { mergeByLook } from "./merge.ts";
import { buildObject } from "./objects.ts";
import { foliageMaterial, perennialGeometry, type Wind } from "./perennials.ts";
import { buildSurroundings } from "./surroundings.ts";
import { addWoody, treeParts, type Placement, type TreeModels } from "./trees.ts";

export interface GardenScene {
  group: THREE.Group;
  ground: Ground;
  /** Lamps that light up at dusk. */
  lamps: Lamp[];
  /** Sets how much the lamps glow, 0 to 1. */
  setNight(night: number): void;
  dispose(): void;
}

export interface GardenOptions {
  month: number;
  blades: number;
  wind: Wind;
}

const SURFACE_TEXTURES = {
  gravel: ["gravel", 0.8],
  crushedStone: ["crushedStone", 0.7],
  paving: ["paving", 0.5555],
  slabs: ["slabs", 0.8333],
  terraceTiles: ["terraceTiles", 0.8333],
  concrete: ["concrete", 0.3],
} as const;

export function buildGarden(
  kit: Kit,
  models: TreeModels,
  site: Site,
  stage: StageSite,
  { month, blades, wind }: GardenOptions,
): GardenScene {
  const { plan, data } = site;
  const plants = plantsOf(data);
  const parts = treeParts(kit);
  const result = group();
  /** Static parts, which merge by look at the end. */
  const solid = group();
  /** Lamp bodies. Their glass glows, so they merge on their own. */
  const lampBodies = group();
  const glass = kit.own(new THREE.MeshStandardMaterial({ color: "#fff3da", emissive: "#ffd79a", emissiveIntensity: 0 }));
  const lamps: Lamp[] = [];
  const { terrain, groundAt } = stage;

  // Plants of one species share one draw call, also across beds.
  const perennials = new Map<string, THREE.Matrix4[]>();
  const woody = new Map<string, Placement[]>();
  const dummy = new THREE.Object3D();
  const place = (name: string, x: number, y: number, z: number, rotation: number, scale: number): void => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rotation, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    let list = perennials.get(name);
    if (!list) perennials.set(name, (list = []));
    list.push(dummy.matrix.clone());
  };
  const placeWoody = (name: string, spot: Placement): void => {
    let list = woody.get(name);
    if (!list) woody.set(name, (list = []));
    list.push(spot);
  };

  // ---------- Surfaces, beds and slabs ----------
  const areas: PaintedArea[] = [];
  for (const room of plan.rooms) {
    const ground = stage.grounds.get(room.id)!;
    if (ground.kind === "paint") areas.push({ outline: room.points, paint: ground.paint });
    else if (ground.kind === "bed") {
      areas.push({ outline: room.points, paint: "mulch" });
      solid.add(bedEdge(kit, room.points, terrain));
      const spots = layoutBed({ outline: room.points, seed: room.id, ...ground }, plants);
      for (const spot of spots) {
        const plant = plants.get(spot.plant)!;
        const [x, y, z] = [spot.x * M, terrain(spot.x, spot.y) * M, spot.y * M];
        if (plant.form === "shrub" || plant.form === "tree") {
          placeWoody(spot.plant, {
            growth: spot.scale,
            x, y: y - 0.03, z, rotation: spot.rotation, scaleX: spot.scale, scaleY: spot.scale, scaleZ: spot.scale,
          });
        } else place(spot.plant, x, y, z, spot.rotation, spot.scale);
      }
    }
  }

  // ---------- Plants and garden objects of the plan ----------
  for (const piece of plan.pieces) {
    const look = stage.looks.get(piece.id)!;
    const onGround = piece.elevation < 5 && piece.levelElevation <= GROUND_FLOOR;
    const ground = piece.levelElevation + (onGround ? groundAt(piece.x, piece.y) : 0);
    const base = (ground + (piece.elevation < 5 ? 0 : piece.elevation)) * M;
    if (look.kind === "plant") {
      const plant = plants.get(look.species) ?? plants.get("tree")!;
      // The plan holds the full size. The scale makes a young plant.
      const scaleX = ((piece.width + piece.depth) / 2 / plant.width) * look.scale;
      const scaleY = (piece.height / plant.height) * look.scale;
      if (plant.form === "tree" || plant.form === "shrub") {
        placeWoody(plants.has(look.species) ? look.species : "tree", {
          growth: look.scale, x: piece.x * M, y: base - 0.03, z: piece.y * M, rotation: -piece.angle, scaleX, scaleY, scaleZ: scaleX,
        });
        if (plant.form === "tree" && stage.isOutdoors(piece.x, piece.y)) {
          areas.push({ outline: circle(piece.x, piece.y, 30 + 60 * look.scale), paint: "mulch" });
        }
      } else place(look.species, piece.x * M, base, piece.y * M, -piece.angle, scaleX);
    } else if (look.kind === "garden") {
      const built = buildObject(kit, look.type, {
        width: look.width * M,
        depth: look.depth * M,
        height: piece.height * M,
      });
      built.object.position.set(piece.x * M, base, piece.y * M);
      built.object.rotation.y = -piece.angle;
      solid.add(built.object);
      built.object.updateMatrixWorld(true);
      if (built.lamp) lamps.push({ position: built.object.localToWorld(new THREE.Vector3(...built.lamp)), power: 3 });
      const random = seededRandom(hashText(piece.id));
      for (const spot of built.plants ?? []) {
        if (!plants.has(spot.plant)) continue;
        const at = built.object.localToWorld(new THREE.Vector3(spot.x, spot.y, spot.z));
        place(spot.plant, at.x, at.y, at.z, spot.rotation, 0.85 + 0.25 * random());
      }
    }
  }

  // ---------- Raised floors ----------
  for (const { room, ground } of stage.slabs) {
    const [texture, repeat] = SURFACE_TEXTURES[ground.surface];
    const lowest = Math.min(ground.top - 15, ...room.points.map(([x, y]) => terrain(x, y) - 10));
    const slab = prism(room.points, lowest * M, ground.top * M, [
      kit.material("#ffffff", { map: kit.textures[texture] }),
      kit.material("#b9b7b1", { map: kit.textures.concrete }),
    ]);
    scaleUv(slab.geometry, repeat);
    solid.add(slab);
    areas.push({ outline: room.points, paint: "built" });
  }
  for (const outline of site.buildings) areas.push({ outline, paint: "built" });

  // ---------- House ----------
  const house = data?.house;
  for (const roof of site.roofs) solid.add(buildRoof(kit, roof, data ? "#f3f1ec" : "#d8d5ce"));
  for (const canopy of house?.canopies ?? []) solid.add(buildCanopy(kit, canopy));
  for (const panels of house?.solarPanels ?? []) {
    const [x, y] = panels.outline[0] ?? [0, 0];
    const modules = buildSolarPanels(kit, panels, roofTopAt(site.roofs, x + 50, y + 50));
    kit.own(modules.geometry);
    result.add(modules);
  }
  for (const chimney of house?.chimneys ?? []) {
    solid.add(buildChimney(kit, chimney, roofTopAt(site.roofs, chimney.x, chimney.y)));
  }

  // ---------- Fences and lamps ----------
  const stageId = stage.stage;
  for (const fence of data?.fences ?? []) {
    if (fence.type === "chainLink" && isInStage(fence, stageId)) solid.add(buildFence(kit, fence, terrain));
  }
  for (const light of data?.lights ?? []) {
    if (!isInStage(light, stageId)) continue;
    const canopy = house?.canopies?.find((c) => insideCanopy(c.outline, light.x, light.y));
    const built = buildLamp(kit, light, groundAt(light.x, light.y), canopy?.bottom ?? 280, glass);
    lampBodies.add(built.body);
    lamps.push(built.lamp);
  }

  // ---------- Surroundings ----------
  const siteData = data?.site;
  const streetEdge = siteData?.surroundings && siteData.boundary ? (siteData.streetEdge ?? null) : null;
  if (siteData?.surroundings) {
    const around = buildSurroundings(kit, models, parts, {
      boundary: site.boundary,
      streetEdge: siteData.streetEdge ?? 0,
      height: terrain,
      month,
      tree: plants.get("Umgebungsbaum") as FullPlant,
      wind,
    });
    for (const child of [...around.children]) (child instanceof THREE.InstancedMesh ? result : solid).add(child);
  }
  const ground = buildGround(kit, {
    boundary: site.boundary,
    height: terrain,
    areas,
    streetEdge,
    hills: Boolean(siteData?.surroundings),
    month,
    blades,
    wind,
  });
  result.add(ground.group);

  // ---------- Plants ----------
  const geometries: THREE.BufferGeometry[] = [];
  const leafMaterial = kit.own(foliageMaterial(new THREE.MeshStandardMaterial({ vertexColors: true }), wind, 1.6));
  for (const [name, matrices] of perennials) {
    const plant = plants.get(name)!;
    const geometry = perennialGeometry(name, plant, month);
    geometries.push(geometry);
    const instances = new THREE.InstancedMesh(geometry, leafMaterial, matrices.length);
    const random = seededRandom(hashText(name));
    const color = new THREE.Color();
    matrices.forEach((matrix, i) => {
      instances.setMatrixAt(i, matrix);
      instances.setColorAt(i, color.setScalar(0.88 + 0.24 * random()));
    });
    instances.computeBoundingSphere();
    result.add(instances);
  }
  for (const [name, places] of woody) {
    // Two shapes for shrubs, so that neighbours differ.
    const variants = plants.get(name)!.form === "shrub" && places.length > 1 ? 2 : 1;
    for (let v = 0; v < variants; v++) {
      const own = places.filter((_, i) => i % variants === v);
      addWoody(result, kit, models, parts, name, plants.get(name)!, own, month, wind, v);
    }
  }

  const merged = mergeByLook([solid]);
  const mergedLamps = mergeByLook([lampBodies]);
  const glowing = mergedLamps.group.children
    .map((child) => (child as THREE.Mesh).material as THREE.MeshStandardMaterial)
    .filter((material) => material.emissive.getHex() === glass.emissive.getHex());
  lampBodies.traverse((object) => {
    if (object instanceof THREE.Mesh) (object.geometry as THREE.BufferGeometry).dispose();
  });
  solid.traverse((object) => {
    if (object instanceof THREE.InstancedMesh) object.dispose();
    else if (object instanceof THREE.Mesh) (object.geometry as THREE.BufferGeometry).dispose();
  });
  result.add(merged.group, mergedLamps.group);
  castShadows(result);
  // The ground only receives shadows.
  ground.group.traverse((object) => {
    object.castShadow = false;
    object.receiveShadow = true;
  });

  return {
    group: result,
    ground,
    lamps,
    setNight(night) {
      for (const material of glowing) material.emissiveIntensity = 7 * night;
    },
    dispose() {
      result.traverse((object) => {
        if (object instanceof THREE.InstancedMesh) object.dispose();
      });
      ground.group.traverse((object) => {
        if (object instanceof THREE.Mesh) (object.geometry as THREE.BufferGeometry).dispose();
      });
      geometries.forEach((geometry) => geometry.dispose());
      merged.dispose();
      mergedLamps.dispose();
    },
  };
}

/** Solid things cast and receive shadows. Glass and nets cast none. */
export function castShadows(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.receiveShadow = true;
    const material = object.material as THREE.Material | THREE.Material[];
    object.castShadow = !object.userData["noShadow"] && !(Array.isArray(material) ? material : [material])[0]!.transparent;
  });
}

function insideCanopy(outline: Point[], x: number, y: number): boolean {
  const xs = outline.map((p) => p[0]);
  const ys = outline.map((p) => p[1]);
  return x >= Math.min(...xs) && x <= Math.max(...xs) && y >= Math.min(...ys) && y <= Math.max(...ys);
}

function circle(x: number, y: number, radius: number): Point[] {
  return Array.from({ length: 28 }, (_, i): Point => {
    const a = (i / 28) * Math.PI * 2;
    return [x + radius * Math.cos(a), y + radius * Math.sin(a)];
  });
}

/** A narrow metal edge around a bed. */
function bedEdge(kit: Kit, outline: Point[], ground: (x: number, y: number) => number): THREE.Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  let count = 0;
  outline.forEach((a, i) => {
    const b = outline[(i + 1) % outline.length]!;
    const parts = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 60));
    for (let j = 0; j <= parts; j++) {
      const x = a[0] + ((b[0] - a[0]) * j) / parts;
      const y = a[1] + ((b[1] - a[1]) * j) / parts;
      const h = ground(x, y) * M;
      positions.push(x * M, h - 0.05, y * M, x * M, h + 0.045, y * M);
      if (j) indices.push(count - 2, count - 1, count, count - 1, count + 1, count);
      count += 2;
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, kit.material("#5a4334", { side: THREE.DoubleSide }));
}
