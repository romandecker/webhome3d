import * as THREE from "three";
import {
  HomeDoorOrWindow,
  type Content,
  type Home,
  type HomePieceOfFurniture,
  type Level,
  type Room,
  type Wall,
} from "sweethome3dts/SweetHome3D";
import { HomePieceOfFurniture3D } from "sweethome3dts/HomePieceOfFurniture3D";
import { ModelManager } from "sweethome3dts/ModelManager";
import { Room3D } from "sweethome3dts/Room3D";
import { TextureManager } from "sweethome3dts/TextureManager";
import { Wall3D } from "sweethome3dts/Wall3D";
import type { Node3D } from "sweethome3dts/scene3d";
import type { Point } from "./gardenData.ts";
import { nearestOnSegment } from "./geometry.ts";
import { flatten } from "./planModel.ts";
import { M } from "./scene/kit.ts";
import { mergeByLook, type Merged } from "./scene/merge.ts";
import { SceneConverter, type ConvertOptions } from "./sceneConverter.ts";

/** Longest time that the build blocks the event loop, apart from one heavy object. */
const SLICE_MS = 50;
/** Walls lower than this do not set a ceiling height. In cm. */
const CEILING_WALL_HEIGHT = 200;

/** Parts that are the same in all stages are "static". The others can be hidden or moved. */
export type Part = "static" | "movable";

export interface HouseSelection {
  walls: Map<string, Part>;
  rooms: Map<string, Part>;
  /** Rooms that are built without a ceiling. */
  openRooms: Set<string>;
  pieces: Map<string, Part>;
  /** The outer side of a facade wall, and its colour #rrggbb. */
  facades: Map<string, { side: "left" | "right"; color: string }>;
}

export interface House {
  /** All static parts, merged. */
  fixed: Merged;
  /** Parts by plan object ID, for each stage to arrange. */
  movable: Map<string, THREE.Group>;
  /** Walls, rooms and furniture that the engine could not build. */
  failures: number;
  dispose(): void;
}

interface Job {
  id: string;
  part: Part;
  facade: boolean;
  /** A door or window, so that its see-through parts are glass. */
  glazed: boolean;
  create: () => Node3D;
  options?: ConvertOptions;
}

/**
 * Builds the three.js house from the live Home, so scratch edits are included.
 *
 * The engine loads models and textures asynchronously. This function first
 * waits for all of them. Then each engine node builds synchronously, so nothing
 * arrives late. Between nodes it returns to the event loop, so that the app
 * stays usable on a phone. Returns null if `signal` aborts.
 */
export async function buildHouse(
  home: Home,
  selection: HouseSelection,
  plaster: THREE.Texture,
  signal: AbortSignal,
  onTextureChange: () => void,
): Promise<House | null> {
  const walls = home.getWalls().filter((wall) => selection.walls.has(wall.getId()));
  const rooms = home.getRooms().filter((room) => selection.rooms.has(room.getId()));
  const pieces = flatten(home.getFurniture()).filter((piece) => selection.pieces.has(piece.getId()));

  // A resource can take long, or never answer. Do not wait after an abort.
  await Promise.race([preload(walls, rooms, pieces), aborted(signal)]);

  const jobs: Job[] = [
    ...walls.map((wall): Job => ({
      id: wall.getId(),
      part: selection.walls.get(wall.getId())!,
      facade: selection.facades.has(wall.getId()),
      glazed: false,
      create: () => withFacadeColor(wall, selection.facades.get(wall.getId()), () => new Wall3D(wall, home, null, true)),
      options: { opaque: true },
    })),
    ...rooms.map((room): Job => ({
      id: room.getId(),
      part: selection.rooms.get(room.getId())!,
      facade: false,
      glazed: false,
      create: () => new Room3D(room, home, null, selection.openRooms.has(room.getId()), true),
      // The engine applies the wall transparency to floors and ceilings too.
      options: { opaque: true },
    })),
    ...pieces.map((piece): Job => ({
      id: piece.getId(),
      part: selection.pieces.get(piece.getId())!,
      facade: false,
      glazed: piece instanceof HomeDoorOrWindow,
      create: () => new HomePieceOfFurniture3D(piece, home, null, true),
    })),
  ];

  const fixed = new SceneConverter(onTextureChange);
  const glazing = new SceneConverter(onTextureChange);
  const facades = new SceneConverter(onTextureChange);
  const movable = new Map<string, THREE.Group>();
  const facadeColors = new Set([...selection.facades.values()].map((f) => f.color.toLowerCase()));
  let failures = 0;
  let next = 0;
  while (next < jobs.length) {
    await yieldToEventLoop();
    if (signal.aborted) return null;
    const deadline = performance.now() + SLICE_MS;
    withWholeHouse(home, () => {
      do {
        const job = jobs[next++]!;
        const converter =
          job.part === "movable"
            ? new SceneConverter(onTextureChange)
            : job.facade
              ? facades
              : job.glazed
                ? glazing
                : fixed;
        try {
          converter.add(job.create(), job.options);
          if (job.part === "movable") {
            const group = inMetres(converter.build());
            if (job.facade) addPlaster(group, plaster, facadeColors);
            if (job.glazed) darkenGlass(group);
            movable.set(job.id, group);
          }
        } catch (error) {
          failures++;
          console.warn("Garden view: could not build an object", error);
        }
      } while (next < jobs.length && performance.now() < deadline);
    });
  }

  const facadeGroup = inMetres(facades.build());
  addPlaster(facadeGroup, plaster, facadeColors);
  const fixedGroup = inMetres(fixed.build());
  const glazingGroup = inMetres(glazing.build());
  darkenGlass(glazingGroup);
  const groups = [fixedGroup, facadeGroup, glazingGroup];
  const merged = mergeByLook(groups);
  groups.forEach(disposeGeometries);
  return {
    fixed: merged,
    movable,
    failures,
    dispose() {
      merged.dispose();
      for (const group of [...groups, ...movable.values()]) disposeMeshes(group);
    },
  };
}

/** Outdoor light shows on glass, so a window looks dark from outside. */
const GLASS_OUTSIDE = 0.5;
/** From inside, the garden shows through. */
const GLASS_INSIDE = 0.06;

/** Darkens the glass of a group and marks it. Copies of a material keep the mark. */
function darkenGlass(group: THREE.Group): void {
  for (const child of group.children) {
    const material = (child as THREE.Mesh).material as THREE.MeshStandardMaterial;
    if (material.opacity >= 1 || material.map) continue;
    material.color.set("#1c2529");
    material.opacity = GLASS_OUTSIDE;
    material.userData["glass"] = true;
    material.roughness = 0.04;
    material.metalness = 0.3;
  }
}

/** Clears the glass for a visitor inside the house, so that the garden shows through. */
export function setGlass(roots: readonly THREE.Object3D[], inside: boolean): void {
  for (const root of roots) {
    root.traverse((object) => {
      const material = (object as THREE.Mesh).material as THREE.Material | undefined;
      if (material?.userData?.["glass"]) material.opacity = inside ? GLASS_INSIDE : GLASS_OUTSIDE;
    });
  }
}

/** The converter works in cm. */
function inMetres(group: THREE.Group): THREE.Group {
  group.scale.setScalar(M);
  return group;
}

function disposeGeometries(group: THREE.Group): void {
  for (const child of group.children) (child as THREE.Mesh).geometry.dispose();
}

function disposeMeshes(group: THREE.Group): void {
  for (const child of group.children) {
    const mesh = child as THREE.Mesh;
    mesh.geometry.dispose();
    const material = mesh.material as THREE.MeshStandardMaterial;
    material.map?.dispose();
    material.dispose();
  }
}

/** Puts a rough plaster on the faces in a facade colour. One repeat is 1.4 m. */
function addPlaster(group: THREE.Group, plaster: THREE.Texture, colors: Set<string>): void {
  for (const child of group.children) {
    const mesh = child as THREE.Mesh;
    const material = mesh.material as THREE.MeshStandardMaterial;
    if (material.map || !colors.has(`#${material.color.getHexString()}`)) continue;
    const position = mesh.geometry.getAttribute("position");
    const normal = mesh.geometry.getAttribute("normal");
    const uv = new Float32Array(position.count * 2);
    for (let i = 0; i < position.count; i++) {
      const along = Math.abs(normal.getX(i)) > Math.abs(normal.getZ(i)) ? position.getZ(i) : position.getX(i);
      uv[i * 2] = along / 140;
      uv[i * 2 + 1] = position.getY(i) / 140;
    }
    mesh.geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    // The kit owns the plaster texture, so this is a copy that it can dispose.
    material.map = plaster.clone();
  }
}

/** Gives the engine the facade colour for the outer side, without a change to the plan. */
function withFacadeColor<T>(
  wall: Wall,
  facade: { side: "left" | "right"; color: string } | undefined,
  build: () => T,
): T {
  if (!facade) return build();
  const side = facade.side === "left" ? "Left" : "Right";
  const color = 0xff000000 | parseInt(facade.color.slice(1), 16);
  const target = wall as unknown as Record<string, () => unknown>;
  target[`get${side}SideColor`] = () => color;
  target[`get${side}SideTexture`] = () => null;
  try {
    return build();
  } finally {
    delete target[`get${side}SideColor`];
    delete target[`get${side}SideTexture`];
  }
}

function aborted(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) resolve();
    else signal.addEventListener("abort", () => resolve(), { once: true });
  });
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * Two answers of the engine differ while it builds for Garden view. Both shadow
 * a method, and do not change the plan.
 *
 * The plan can show only the selected level. Garden view shows the whole house.
 *
 * On the top level, the engine puts a flat ceiling at the height of the highest
 * wall of the plan. One higher wall then leaves a gap above all other rooms.
 * So the walls around the room set the height.
 */
function withWholeHouse(home: Home, build: () => void): void {
  const levels = home.getLevels();
  for (const level of levels) level.isViewableAndVisible = () => level.isViewable();
  const room3D = Room3D.prototype as unknown as { getRoomHeightAt(x: number, y: number): number };
  const engineHeight = room3D.getRoomHeightAt;
  const heights = new Map<Room, number | null>();
  room3D.getRoomHeightAt = function (this: Room3D, x: number, y: number): number {
    const room = this.getUserData() as Room;
    let height = heights.get(room);
    if (height === undefined) heights.set(room, (height = room.isCeilingFlat() ? wallsAround(home, room) : null));
    const engine = engineHeight.call(this, x, y);
    return height === null ? engine : Math.min(engine, height);
  };
  try {
    build();
  } finally {
    room3D.getRoomHeightAt = engineHeight;
    for (const level of levels) {
      delete (level as Partial<Level>).isViewableAndVisible;
    }
  }
}

/** The height of the lowest full wall at the sides of a room, or null. */
function wallsAround(home: Home, room: Room): number | null {
  const level = room.getLevel();
  const points = room.getPoints();
  const samples: Point[] = points.flatMap(([x, y], i): Point[] => {
    const [nx, ny] = points[(i + 1) % points.length]!;
    return [[x, y], [(x + nx) / 2, (y + ny) / 2]];
  });
  const heights: number[] = [];
  for (const wall of home.getWalls()) {
    const height = wall.getHeight() ?? home.getWallHeight();
    if (wall.getLevel() !== level || height < CEILING_WALL_HEIGHT) continue;
    const start: Point = [wall.getXStart(), wall.getYStart()];
    const end: Point = [wall.getXEnd(), wall.getYEnd()];
    const reach = wall.getThickness() / 2 + 5;
    if (samples.some(([x, y]) => nearestOnSegment(start, end, x, y).distance <= reach)) heights.push(height);
  }
  return heights.length > 0 ? (level?.getElevation() ?? 0) + Math.min(...heights) : null;
}

/** Fills the engine's model and texture caches. A failed resource does not reject. */
async function preload(walls: Wall[], rooms: Room[], pieces: HomePieceOfFurniture[]): Promise<void> {
  const models = new Set<Content>();
  const textures = new Set<Content>();
  const addTexture = (texture: { getImage(): Content } | null | undefined): void => {
    if (texture) textures.add(texture.getImage());
  };

  for (const wall of walls) {
    addTexture(wall.getLeftSideTexture());
    addTexture(wall.getRightSideTexture());
    addTexture(wall.getLeftSideBaseboard()?.getTexture());
    addTexture(wall.getRightSideBaseboard()?.getTexture());
  }
  for (const room of rooms) {
    addTexture(room.getFloorTexture());
    addTexture(room.getCeilingTexture());
  }
  for (const piece of pieces) {
    models.add(piece.getModel());
    addTexture(piece.getTexture());
    for (const material of piece.getModelMaterials() ?? []) addTexture(material?.getTexture());
  }

  // A cached model needs no wait. Asking for it would only copy it.
  const modelManager = ModelManager.getInstance();
  const missingModels = [...models].filter(
    (model) => !(model.getURL() in modelManager.loadedModelNodes),
  );
  await Promise.all([
    ...missingModels.map(
      (model) =>
        new Promise<void>((resolve) => {
          modelManager.loadModel(model, false, {
            modelUpdated: () => resolve(),
            modelError: () => resolve(),
          });
        }),
    ),
    ...[...textures].map(
      (image) =>
        new Promise<void>((resolve) => {
          TextureManager.getInstance().loadTexture(image, 0, false, {
            textureUpdated: () => resolve(),
            textureError: () => resolve(),
          });
        }),
    ),
  ]);
}
