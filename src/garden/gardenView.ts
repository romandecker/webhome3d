/**
 * Garden view (ADR-0014). This module is the only entry to three.js, so the
 * app imports it lazily and Vite puts three.js in a separate chunk.
 */
import * as THREE from "three";
import type { Home } from "sweethome3dts/SweetHome3D";
import type { Stage, Viewpoint } from "./gardenData.ts";
import { readGardenData } from "./gardenProperty.ts";
import { boundsOf, isInside } from "./geometry.ts";
import { buildHouse, type House, type HouseSelection, type Part } from "./houseBuilder.ts";
import { readPlanModel, type PlanModel } from "./planModel.ts";
import { buildGarden, type GardenScene } from "./scene/gardenScene.ts";
import { Kit, M } from "./scene/kit.ts";
import { mergeByLook, type Merged } from "./scene/merge.ts";
import { TreeModels } from "./scene/trees.ts";
import { disposeTextures, loadTextures, type Textures } from "./scene/textures.ts";
import { BUILDING_WALL_HEIGHT, createSite, MARKING_WALL_HEIGHT, standsOnGround, stageSite, type Site, type StageSite } from "./site.ts";
import {
  EYE_HEIGHT_CM,
  fieldOfView,
  look,
  startPose,
  viewpointPose,
  walk,
  type Pose,
} from "./walkCamera.ts";
import { attachWalkControls } from "./walkControls.ts";

export interface GardenViewStats {
  loadTimeMs: number;
  triangles: number;
  drawCalls: number;
  failures: number;
  /** Extent of the house as the plan has it: x, height, y. */
  min: [number, number, number];
  max: [number, number, number];
}

export interface GardenView {
  /** Resolves when the scene is on screen, or when the view is disposed first. */
  ready: Promise<void>;
  /** Null until the scene is built. */
  getStats(): GardenViewStats | null;
  /** A message about garden data that cannot be used, or null. */
  getProblem(): string | null;
  /** The stages of the plan. Empty without stages. */
  getStages(): Stage[];
  getStage(): string;
  /** Shows another stage. The plan does not load again. */
  setStage(id: string): void;
  getMonth(): number;
  /** Shows the plants and the ground of a month, 1 to 12. */
  setMonth(month: number): void;
  getViewpoints(): Viewpoint[];
  goToViewpoint(index: number): void;
  getPose(): Pose;
  setPose(pose: Pose): void;
  /** Frees the WebGL context and all GPU memory. */
  dispose(): void;
}

/** Furniture that is flatter than this marks a place in the plan. In cm. */
const MARKING_PIECE_HEIGHT = 2;
/** Direction of the fixed daylight: degrees from north, and above the horizon. */
const SUN_AZIMUTH = 215;
const SUN_ELEVATION = 50;

export function openGardenView(container: HTMLElement, home: Home): GardenView {
  const startTime = performance.now();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, coarse ? 1.6 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.7;
  const canvas = renderer.domElement;
  canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
  container.appendChild(canvas);

  const read = readGardenData(home);
  const data = read?.ok ? read.data : null;
  const problem =
    read && !read.ok
      ? `The garden data cannot be read, so the garden shows without it. ${read.errors[0]}` +
        (read.errors.length > 1 ? ` (and ${read.errors.length - 1} more problems)` : "")
      : null;
  if (read?.ok && read.warnings.length > 0) console.warn("Garden view: garden data", read.warnings);
  const plan = readPlanModel(home);
  const site = createSite(plan, data);
  const stages = data?.stages ?? [];
  const wanted = stages.find((stage) => stage.id === data?.defaultStage) ?? stages[0];
  let stageId = wanted?.id ?? "";
  let month = new Date().getMonth() + 1;
  const stageSites = new Map<string, StageSite>();
  const siteOf = (id: string): StageSite => {
    let found = stageSites.get(id);
    if (!found) stageSites.set(id, (found = stageSite(site, id)));
    return found;
  };

  const scene = new THREE.Scene();
  const sky = skyTexture();
  scene.background = sky;
  scene.fog = new THREE.Fog(0xbccddd, 120, 900);
  scene.add(new THREE.HemisphereLight(0xe6eefc, 0xb0aea4, 2.9));
  const sun = new THREE.DirectionalLight(0xfff1dc, 3.4);
  const azimuth = THREE.MathUtils.degToRad(SUN_AZIMUTH) + plan.northDirection;
  const elevation = THREE.MathUtils.degToRad(SUN_ELEVATION);
  sun.position.set(
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    -Math.cos(azimuth) * Math.cos(elevation),
  );
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 2500);
  camera.rotation.order = "YXZ";

  let pose: Pose = { x: 0, z: 0, yaw: 0, pitch: 0 };
  const area = boundsOf(site.boundary);
  let stats: GardenViewStats | null = null;
  let dirty = true;
  const invalidate = (): void => {
    dirty = true;
  };

  const resize = (): void => {
    const { clientWidth, clientHeight } = container;
    if (clientWidth === 0 || clientHeight === 0) return;
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.fov = fieldOfView(camera.aspect);
    camera.updateProjectionMatrix();
    invalidate();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  const controls = attachWalkControls(
    canvas,
    (dx, dy) => {
      pose = look(pose, dx, dy);
      invalidate();
    },
    invalidate,
  );

  let textures: Textures | null = null;
  let kit: Kit | null = null;
  const treeModels = new TreeModels();
  let house: House | null = null;
  let garden: GardenScene | null = null;
  let arranged: Merged | null = null;

  /** Builds everything that depends on the stage or the month. */
  const rebuild = (): void => {
    if (!textures || !house) return;
    if (garden) {
      scene.remove(garden.group);
      garden.dispose();
    }
    if (arranged) {
      scene.remove(arranged.group);
      arranged.dispose();
    }
    kit?.dispose();
    kit = new Kit(textures);
    const current = siteOf(stageId);
    garden = buildGarden(kit, treeModels, site, current, { month, blades: coarse ? 18_000 : 45_000 });
    scene.add(garden.group);
    arranged = mergeByLook(arrange(plan, current, house));
    scene.add(arranged.group);
    invalidate();
  };

  let lastTime = performance.now();
  renderer.setAnimationLoop((time) => {
    const seconds = Math.min(0.1, Math.max(0, (time - lastTime) / 1000));
    lastTime = time;
    const input = controls.input();
    if (input.forward !== 0 || input.strafe !== 0) {
      pose = limitTo(area, pose, walk(pose, input, seconds));
      dirty = true;
    }
    // Draw only on change, to save the battery of a phone.
    if (!dirty || !stats || !garden) return;
    dirty = false;
    const height = pose.height ?? siteOf(stageId).groundAt(pose.x, pose.z) + EYE_HEIGHT_CM;
    camera.position.set(pose.x * M, height * M, pose.z * M);
    camera.rotation.set(pose.pitch, pose.yaw, 0);
    garden.ground.follow(camera.position);
    renderer.render(scene, camera);
    stats.drawCalls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
  });

  const abort = new AbortController();
  const load = async (): Promise<void> => {
    const loaded = await loadTextures(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
    if (abort.signal.aborted) return disposeTextures(loaded);
    textures = loaded;
    const selection = selectHouse(plan, site, (stages.length > 0 ? stages.map((s) => s.id) : [stageId]).map(siteOf), home);
    const built = await buildHouse(home, selection, loaded.plaster, abort.signal, invalidate);
    if (!built) return;
    if (abort.signal.aborted) return built.dispose();
    house = built;
    scene.add(house.fixed.group);

    const first = data?.viewpoints?.[0];
    if (first) pose = viewpointPose(first);
    else {
      const near = site.buildings.length > 0 ? site.buildings.flat() : site.boundary;
      const bounds = boundsOf(near);
      pose = startPose({ minX: bounds.minX, maxX: bounds.maxX, maxZ: bounds.maxY }, camera.aspect);
    }
    // Measure before the parts move down to the ground, so that the numbers
    // match the plan.
    const bounds = houseBounds(house);
    rebuild();

    stats = {
      loadTimeMs: Math.round(performance.now() - startTime),
      triangles: 0,
      drawCalls: 0,
      failures: house.failures,
      min: bounds.min.toArray(),
      max: bounds.max.toArray(),
    };
    invalidate();
  };
  const ready = load();

  return {
    ready,
    getStats: () => (stats ? { ...stats } : null),
    getProblem: () => problem,
    getStages: () => stages.map((stage) => ({ ...stage })),
    getStage: () => stageId,
    setStage(id) {
      if (id === stageId || !stages.some((stage) => stage.id === id)) return;
      stageId = id;
      rebuild();
    },
    getMonth: () => month,
    setMonth(next) {
      const valid = Math.min(12, Math.max(1, Math.round(next)));
      if (valid === month) return;
      month = valid;
      rebuild();
    },
    getViewpoints: () => [...(data?.viewpoints ?? [])],
    goToViewpoint(index) {
      const view = data?.viewpoints?.[index];
      if (!view) return;
      pose = viewpointPose(view);
      invalidate();
    },
    getPose: () => ({ ...pose }),
    setPose(next) {
      pose = { ...next };
      invalidate();
    },
    dispose() {
      abort.abort();
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      controls.dispose();
      garden?.dispose();
      arranged?.dispose();
      house?.dispose();
      kit?.dispose();
      treeModels.dispose();
      if (textures) disposeTextures(textures);
      sky.dispose();
      renderer.dispose();
      // Browsers limit the number of live contexts. Do not wait for the GC.
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

/** How far the walk goes beyond the plot, in cm. */
const WALK_MARGIN = 2000;

/** Stops a step at the edge of the walking area. A start outside it stays free to come back. */
function limitTo(area: ReturnType<typeof boundsOf>, from: Pose, to: Pose): Pose {
  const clamp = (value: number, before: number, low: number, high: number): number =>
    Math.min(Math.max(value, Math.min(before, low - WALK_MARGIN)), Math.max(before, high + WALK_MARGIN));
  return { ...to, x: clamp(to.x, from.x, area.minX, area.maxX), z: clamp(to.z, from.z, area.minY, area.maxY) };
}

/** A pale gradient. The real sky comes later. */
function skyTexture(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 2;
  canvas.height = 256;
  const context = canvas.getContext("2d")!;
  const gradient = context.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, "#8fbbe6");
  gradient.addColorStop(0.55, "#d6e6f2");
  gradient.addColorStop(1, "#dfe6ea");
  context.fillStyle = gradient;
  context.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * The walls, rooms and furniture that the engine builds. Objects that the
 * garden draws itself are not in the list, so their models do not load.
 */
function selectHouse(plan: PlanModel, site: Site, stages: StageSite[], home: Home): HouseSelection {
  const selection: HouseSelection = {
    walls: new Map(),
    rooms: new Map(),
    openRooms: new Set(),
    pieces: new Map(),
    facades: new Map(),
  };
  const partOf = (uses: boolean[], movable: boolean): Part | null =>
    !uses.includes(true) ? null : movable || uses.includes(false) ? "movable" : "static";

  const outdoors = stages[0]!.isOutdoors;
  const facades = site.data?.house?.facades ?? [];
  for (const wall of plan.walls) {
    const middle = [(wall.start[0] + wall.end[0]) / 2, (wall.start[1] + wall.end[1]) / 2] as const;
    const outside = outdoors(...middle) && outdoors(...wall.start) && outdoors(...wall.end);
    if (outside && wall.height <= MARKING_WALL_HEIGHT) continue;
    // A low wall outside follows the terrain.
    selection.walls.set(wall.id, outside && wall.height < BUILDING_WALL_HEIGHT ? "movable" : "static");
    const color = facades.find((facade) => facade.walls.includes(wall.id))?.color;
    const points = home.getWalls().find((own) => own.getId() === wall.id)?.getPoints();
    if (!color || !points) continue;
    // The engine lists the points of the left side first.
    const half = points.length / 2;
    const [a, b] = [points[Math.floor((half - 1) / 2)]!, points[Math.ceil((half - 1) / 2)]!];
    const left = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
    // Just beyond the left face.
    const beyond = [left[0] + (left[0] - middle[0]) * 0.3, left[1] + (left[1] - middle[1]) * 0.3] as const;
    const roofed = (p: readonly [number, number]): boolean => site.roofs.some((roof) => isInside(roof.outline, ...p));
    selection.facades.set(wall.id, { side: roofed(beyond) ? "right" : "left", color });
  }
  for (const room of plan.rooms) {
    const uses = stages.map((stage) => ["indoor", "floor"].includes(stage.grounds.get(room.id)!.kind));
    const part = partOf(uses, false);
    if (part) selection.rooms.set(room.id, part);
    // A floor outdoors gets no ceiling.
    if (stages.every((stage) => stage.grounds.get(room.id)!.kind !== "indoor")) selection.openRooms.add(room.id);
  }
  for (const piece of plan.pieces) {
    const uses = stages.map((stage) => stage.looks.get(piece.id)!.kind === "model");
    // A flat sheet on the ground outside is a mark in the plan, not a thing.
    if (piece.height <= MARKING_PIECE_HEIGHT && piece.elevation < 5 && outdoors(piece.x, piece.y)) continue;
    if (roadBesideStreet(site, piece)) continue;
    const part = partOf(uses, standsOnGround(stages[0]!, piece));
    if (part) selection.pieces.set(piece.id, part);
  }
  return selection;
}

/** A road of the plan lies where the invented street is. */
function roadBesideStreet(site: Site, piece: PlanModel["pieces"][number]): boolean {
  return (
    site.data?.site?.surroundings === true &&
    site.data.site.boundary !== undefined &&
    site.data.site.streetEdge !== undefined &&
    /\broad\b|route|stra(ß|ss)e/i.test(`${piece.name} ${piece.catalogId ?? ""}`) &&
    !isInside(site.boundary, piece.x, piece.y)
  );
}

/** The movable parts of one stage, each at its height. */
function arrange(plan: PlanModel, stage: StageSite, house: House): THREE.Object3D[] {
  const shown: THREE.Object3D[] = [];
  const show = (id: string, height: number): void => {
    const part = house.movable.get(id);
    if (!part) return;
    part.position.y = height * M;
    shown.push(part);
  };
  for (const wall of plan.walls) {
    const ends = [wall.start, wall.end].map((point) => stage.groundAt(...point));
    show(wall.id, Math.min(...ends));
  }
  for (const room of plan.rooms) {
    if (["indoor", "floor"].includes(stage.grounds.get(room.id)!.kind)) show(room.id, 0);
  }
  for (const piece of plan.pieces) {
    if (stage.looks.get(piece.id)!.kind !== "model") continue;
    if (!standsOnGround(stage, piece)) {
      show(piece.id, 0);
      continue;
    }
    // A flat thing must lie above the highest ground below it.
    const reach = Math.min(piece.width, piece.depth) / 2;
    const heights = [[0, 0], [reach, 0], [-reach, 0], [0, reach], [0, -reach]].map(([dx, dy]) =>
      stage.groundAt(piece.x + dx!, piece.y + dy!),
    );
    show(piece.id, piece.height < 10 ? Math.max(...heights) + 0.5 : heights[0]!);
  }
  return shown;
}

/** The box of the walls, rooms and furniture, in plan units. */
function houseBounds(house: House): THREE.Box3 {
  const bounds = new THREE.Box3();
  for (const object of [house.fixed.group, ...house.movable.values()]) bounds.expandByObject(object);
  if (bounds.isEmpty()) return bounds;
  bounds.min.divideScalar(M);
  bounds.max.divideScalar(M);
  return bounds;
}
