import * as THREE from "three";
import {
  HomeFurnitureGroup,
  type Content,
  type Home,
  type HomePieceOfFurniture,
  type Level,
} from "sweethome3dts/SweetHome3D";
import { HomePieceOfFurniture3D } from "sweethome3dts/HomePieceOfFurniture3D";
import { ModelManager } from "sweethome3dts/ModelManager";
import { Room3D } from "sweethome3dts/Room3D";
import { TextureManager } from "sweethome3dts/TextureManager";
import { Wall3D } from "sweethome3dts/Wall3D";
import type { Node3D } from "sweethome3dts/scene3d";
import { SceneConverter, type ConvertOptions } from "./sceneConverter.ts";

/** Longest time that the build blocks the event loop, apart from one heavy object. */
const SLICE_MS = 50;

export interface House {
  group: THREE.Group;
  /** Walls, rooms and furniture that the engine could not build. */
  failures: number;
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
  signal: AbortSignal,
  onTextureChange: () => void,
): Promise<House | null> {
  const walls = home.getWalls().filter((wall) => isShown(wall.getLevel()));
  const rooms = home.getRooms().filter((room) => isShown(room.getLevel()));
  const pieces = flatten(home.getFurniture()).filter(
    (piece) => piece.isVisible() && isShown(piece.getLevel()),
  );

  // A resource can take long, or never answer. Do not wait after an abort.
  await Promise.race([preload(walls, rooms, pieces), aborted(signal)]);

  const jobs: { create: () => Node3D; options?: ConvertOptions }[] = [
    ...walls.map((wall) => ({
      create: () => new Wall3D(wall, home, null, true),
      options: { opaque: true },
    })),
    ...rooms.map((room) => ({
      create: () => new Room3D(room, home, null, false, true),
      // The engine applies the wall transparency to floors and ceilings too.
      options: { opaque: true },
    })),
    ...pieces.map((piece) => ({
      create: () => new HomePieceOfFurniture3D(piece, home, null, true),
    })),
  ];
  const converter = new SceneConverter(onTextureChange);
  let failures = 0;
  let next = 0;
  while (next < jobs.length) {
    await yieldToEventLoop();
    if (signal.aborted) return null;
    const deadline = performance.now() + SLICE_MS;
    withAllViewableLevelsVisible(home.getLevels(), () => {
      do {
        const { create, options } = jobs[next++]!;
        try {
          converter.add(create(), options);
        } catch (error) {
          failures++;
          console.warn("Garden view: could not build an object", error);
        }
      } while (next < jobs.length && performance.now() < deadline);
    });
  }

  return { group: converter.build(), failures };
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

function isShown(level: Level | null): boolean {
  return level === null || level.isViewable();
}

function flatten(furniture: HomePieceOfFurniture[]): HomePieceOfFurniture[] {
  return furniture.flatMap((piece) =>
    piece instanceof HomeFurnitureGroup ? flatten(piece.getFurniture()) : [piece],
  );
}

/**
 * The plan can show only the selected level. Garden view shows the whole
 * house. The engine asks each level, so answer differently while it builds.
 * This shadows the method on the instance, and does not change the plan.
 */
function withAllViewableLevelsVisible(levels: Level[], build: () => void): void {
  for (const level of levels) level.isViewableAndVisible = () => level.isViewable();
  try {
    build();
  } finally {
    for (const level of levels) {
      delete (level as Partial<Level>).isViewableAndVisible;
    }
  }
}

/** Fills the engine's model and texture caches. A failed resource does not reject. */
async function preload(
  walls: ReturnType<Home["getWalls"]>,
  rooms: ReturnType<Home["getRooms"]>,
  pieces: HomePieceOfFurniture[],
): Promise<void> {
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
