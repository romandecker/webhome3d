/**
 * Garden view (ADR-0014). This module is the only entry to three.js, so the
 * app imports it lazily and Vite puts three.js in a separate chunk.
 */
import * as THREE from "three";
import type { Home } from "sweethome3dts/SweetHome3D";
import type { Stage, Viewpoint } from "./gardenData.ts";
import { readGardenData } from "./gardenProperty.ts";
import { boundsOf, isInside, seededRandom } from "./geometry.ts";
import { buildHouse, setGlass, type House, type HouseSelection, type Part } from "./houseBuilder.ts";
import { createMotion, type MotionWorld } from "./motion.ts";
import { stepMower, type Mower } from "./mower.ts";
import { readPlanModel, type PlanModel } from "./planModel.ts";
import { plantsOf } from "./plants.ts";
import type { Point } from "./gardenData.ts";
import { createQualityGovernor, type Quality } from "./quality.ts";
import { createDaylight, type Daylight } from "./scene/daylight.ts";
import { buildGarden, castShadows, type GardenScene } from "./scene/gardenScene.ts";
import { Kit, M } from "./scene/kit.ts";
import { mergeByLook, type Merged } from "./scene/merge.ts";
import { buildMower, disposeMower } from "./scene/mower.ts";
import { TreeModels } from "./scene/trees.ts";
import { disposeTextures, loadTextures, type Textures } from "./scene/textures.ts";
import { stageWorld, type StageWorld } from "./stageWorld.ts";
import { startHour, utcOffsetHours } from "./sun.ts";
import { hitThing, placeLabels, type Thing } from "./things.ts";
import { mapFrame, paintMap } from "./ui/map.ts";
import { createOverlay } from "./ui/overlay.ts";
import { BUILDING_WALL_HEIGHT, createSite, MARKING_WALL_HEIGHT, standsOnGround, stageSite, type Site, type StageSite } from "./site.ts";
import {
  EYE_HEIGHT_CM,
  fieldOfView,
  look,
  startPose,
  viewpointPose,
  type Pose,
} from "./walkCamera.ts";
import { attachWalkControls } from "./walkControls.ts";

export interface GardenViewStats {
  loadTimeMs: number;
  /** Of a frame without a new shadow map. */
  triangles: number;
  drawCalls: number;
  /** Of the last frame that also drew the shadow map. 0 before that. */
  shadowTriangles: number;
  shadowDrawCalls: number;
  /** Quality after the automatic steps down. */
  pixelRatio: number;
  grassBlades: number;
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
  /** Local clock time in hours, 5 to 23. */
  getHour(): number;
  setHour(hour: number): void;
  getViewpoints(): Viewpoint[];
  goToViewpoint(index: number): void;
  getPose(): Pose;
  setPose(pose: Pose): void;
  /** Height of the camera above the floor of the house, in cm. */
  getEyeHeight(): number;
  /** What a new view needs to go on where this one is. */
  getState(): GardenViewState;
  /** Shows Undo and Redo if the plan has edits for them. */
  setHistory(canUndo: boolean, canRedo: boolean): void;
  /** Where the robot mower is, or null. */
  getMower(): { x: number; y: number } | null;
  /** Frees the WebGL context and all GPU memory. */
  dispose(): void;
}

// The app takes these from here, so that they load together with Garden view.
export { GARDEN_DATA_PROPERTY, indexPlan, listPlanObjects } from "./gardenProperty.ts";
export { checkImport, exportFileName, exportText, MAX_IMPORT_BYTES } from "./gardenTransfer.ts";

/** Furniture that is flatter than this marks a place in the plan. In cm. */
const MARKING_PIECE_HEIGHT = 2;
const CHILD_EYE_HEIGHT_CM = 100;
/** A month from the slider waits this long, so that a drag stays smooth. */
const MONTH_DELAY_MS = 160;
/** Names show up to this distance, in cm. */
const NAME_REACH = 2600;
const NAME_REACH_FLIGHT = 6000;

export interface GardenViewState {
  stage: string;
  month: number;
  hour: number;
  child: boolean;
  names: boolean;
  /** Missing until the scene is on screen. */
  pose?: Pose;
}

/** What the controls of Garden view ask the app to do. */
export interface GardenViewActions {
  exportData(): void;
  importData(): void;
  undo(): void;
  redo(): void;
}

export function openGardenView(
  container: HTMLElement,
  home: Home,
  actions: GardenViewActions,
  restore?: GardenViewState,
): GardenView {
  const startTime = performance.now();
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  const quality: Quality = {
    pixelRatio: Math.min(window.devicePixelRatio, coarse ? 1.6 : 2),
    blades: coarse ? 26_000 : 70_000,
  };
  renderer.setPixelRatio(quality.pixelRatio);
  const measure = createQualityGovernor(quality);
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute(
    "aria-label",
    "Garden view. Click to capture the mouse, walk with W A S D, press Esc to stop.",
  );
  canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:none;outline:0;cursor:grab";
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
  const plants = plantsOf(data);
  const stages = data?.stages ?? [];
  const viewpoints = data?.viewpoints ?? [];
  const wanted = stages.find((stage) => stage.id === data?.defaultStage) ?? stages[0];
  let stageId = wanted?.id ?? "";
  let month = new Date().getMonth() + 1;
  const compass = home.getCompass();
  const utcOffset = (): number =>
    utcOffsetHours(compass.getTimeZone(), month, new Date().getFullYear(), compass.getLongitude());
  let hour = startHour(month, compass.getLatitude(), compass.getLongitude(), utcOffset());
  let child = false;
  const stageSites = new Map<string, StageSite>();
  const siteOf = (id: string): StageSite => {
    let found = stageSites.get(id);
    if (!found) stageSites.set(id, (found = stageSite(site, id)));
    return found;
  };
  const worlds = new Map<string, StageWorld>();
  const worldOf = (id: string): StageWorld => {
    let found = worlds.get(id);
    if (!found) worlds.set(id, (found = stageWorld(site, siteOf(id))));
    return found;
  };

  // The view goes on from an earlier one of the same plan.
  if (restore) {
    if (stages.some((stage) => stage.id === restore.stage)) stageId = restore.stage;
    month = restore.month;
    hour = restore.hour;
    child = restore.child;
  }

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(65, 1, 0.06, 4000);
  camera.rotation.order = "YXZ";

  const area = boundsOf(site.boundary);
  const motion = createMotion();
  const limit = (from: Point, [x, z]: Point): Point => {
    const limited = limitTo(area, { x: from[0], z: from[1], yaw: 0, pitch: 0 }, { x, z, yaw: 0, pitch: 0 });
    return [limited.x, limited.z];
  };
  const motionWorld: MotionWorld = {
    move: (from, to) => limit(from, worldOf(stageId).obstacles.move(from, to)),
    limit,
    groundAt: (x, y) => siteOf(stageId).groundAt(x, y),
    get eyeHeight() {
      return child ? CHILD_EYE_HEIGHT_CM : EYE_HEIGHT_CM;
    },
  };

  let stats: GardenViewStats | null = null;
  let loaded = false;
  let dirty = true;
  const invalidate = (): void => {
    dirty = true;
  };

  let textures: Textures | null = null;
  let kit: Kit | null = null;
  let daylight: Daylight | null = null;
  const treeModels = new TreeModels();
  let house: House | null = null;
  let garden: GardenScene | null = null;
  let arranged: Merged | null = null;
  const wind = { value: 0 };
  let mower: { body: THREE.Group; state: Mower; stage: string } | null = null;
  const mowerRandom = seededRandom(5);

  // ---------- Controls on screen ----------
  const frame = mapFrame(site);
  let monthTimer: ReturnType<typeof setTimeout> | undefined;
  let busyTimer: ReturnType<typeof setTimeout> | undefined;

  const teleport = (pose: Pose): void => {
    // A jump must not end inside a wall or an object.
    if (pose.height === undefined) {
      const [x, z] = worldOf(stageId).obstacles.nearestFree(pose.x, pose.z);
      pose = { ...pose, x, z };
    }
    motion.teleport(pose, motionWorld);
    invalidate();
  };
  const showFlightTip = (): void => {
    const flying = motion.pose().height !== undefined;
    const tip = coarse
      ? "Tap a place to land there. Swipe with two fingers to go up or down."
      : "Click a place to land there. Turn the mouse wheel to go up or down.";
    overlay.setTip(flying ? tip : "");
  };
  const goToViewpoint = (index: number): void => {
    const view = viewpoints[index];
    if (!view) return;
    teleport(viewpointPose(view));
    overlay.hideInfo();
    showFlightTip();
  };

  /** Shows a stage or a month after the screen had a chance to say so. */
  const rebuildSoon = (delay: number): void => {
    clearTimeout(busyTimer);
    overlay.setBusy(true);
    busyTimer = setTimeout(() => {
      rebuild();
      overlay.setBusy(false);
    }, delay);
  };
  const showStage = (id: string): boolean => {
    if (id === stageId || !stages.some((stage) => stage.id === id)) return false;
    stageId = id;
    overlay.hideInfo();
    overlay.show({ stage: stageId, month, hour });
    return true;
  };
  const showMonth = (next: number): boolean => {
    const valid = Math.min(12, Math.max(1, Math.round(next)));
    if (valid === month) return false;
    month = valid;
    overlay.show({ stage: stageId, month, hour });
    return true;
  };

  const overlay = createOverlay(
    container,
    { stages, viewpoints, touch: coarse },
    {
      stage(id) {
        if (showStage(id)) rebuildSoon(30);
      },
      month(next) {
        clearTimeout(monthTimer);
        monthTimer = setTimeout(() => {
          if (showMonth(next)) rebuildSoon(30);
        }, MONTH_DELAY_MS);
      },
      hour(next) {
        hour = next;
        setTime();
      },
      viewpoint: goToViewpoint,
      names: invalidate,
      exportData: actions.exportData,
      importData: actions.importData,
      undo: actions.undo,
      redo: actions.redo,
      child(next) {
        child = next;
        invalidate();
      },
      map(u, v) {
        const pose = motion.pose();
        const { height: _, ...grounded } = pose;
        teleport({
          ...grounded,
          x: frame.x + u * frame.width,
          z: frame.y + v * frame.height,
          pitch: pose.pitch < -0.4 ? -0.08 : pose.pitch,
        });
        overlay.setTip("");
      },
    },
  );
  overlay.show({ stage: stageId, month, hour });
  if (restore) overlay.restore(restore);

  // ---------- Time and light ----------
  const setTime = (): void => {
    if (!daylight) return;
    daylight.setTime({
      month,
      hour,
      latitude: compass.getLatitude(),
      longitude: compass.getLongitude(),
      northDirection: plan.northDirection,
      utcOffset: utcOffset(),
    });
    garden?.setNight(daylight.night());
    invalidate();
  };

  // ---------- Tap and click ----------
  const raycaster = new THREE.Raycaster();
  const tap = (clientX: number, clientY: number, onlyInfo: boolean): void => {
    if (!loaded) return;
    const rect = canvas.getBoundingClientRect();
    raycaster.setFromCamera(
      new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((clientY - rect.top) / rect.height) * 2,
      ),
      camera,
    );
    const { origin, direction } = raycaster.ray;
    const world = worldOf(stageId);
    const flying = motion.pose().height !== undefined;
    const hit = hitThing(
      world.things,
      { origin: [origin.x / M, origin.y / M, origin.z / M], direction: [direction.x, direction.y, direction.z] },
      { groundAt: motionWorld.groundAt, blocks: (x, y) => !flying && world.blocks(x, y) },
    );
    if (hit.thing) overlay.showInfo(hit.thing.name, hit.thing.info);
    else overlay.hideInfo();
    if (!hit.ground) return;
    if (flying) {
      const [x, y] = world.obstacles.nearestFree(...hit.ground);
      motion.land(x, y, motionWorld);
      overlay.setTip("");
    } else if (!onlyInfo && !hit.thing?.bed) motion.walkTo(...hit.ground);
    invalidate();
  };

  const controls = attachWalkControls(canvas, overlay.joystick, {
    look(dx, dy) {
      motion.turn((pose) => look(pose, dx, dy));
      invalidate();
    },
    tap: (x, y) => tap(x, y, false),
    inspect() {
      const rect = canvas.getBoundingClientRect();
      tap(rect.left + rect.width / 2, rect.top + rect.height / 2, true);
    },
    viewpoint: goToViewpoint,
    toggleNames: () => overlay.toggleNames(),
    jump: () => motion.jump(),
    zoom(direction) {
      motion.zoom(direction);
      invalidate();
    },
    flying: () => motion.pose().height !== undefined,
    climb(pixels) {
      motion.climb(pixels);
      invalidate();
    },
    close: () => overlay.hideInfo(),
    captured: (captured) => overlay.setCaptured(captured),
    stick: (state) => overlay.setStick(state),
    changed: invalidate,
    used: () => overlay.used(),
  });

  const resize = (): void => {
    const { clientWidth, clientHeight } = container;
    if (clientWidth === 0 || clientHeight === 0) return;
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.fov = fieldOfView(camera.aspect);
    camera.updateProjectionMatrix();
    invalidate();
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  /** Builds everything that depends on the stage or the month. */
  const rebuild = (): void => {
    if (!textures || !house || !daylight) return;
    if (garden) {
      scene.remove(garden.group);
      garden.dispose();
    }
    if (arranged) {
      scene.remove(arranged.group);
      arranged.dispose();
    }
    if (mower) {
      scene.remove(mower.body);
      disposeMower(mower.body);
    }
    kit?.dispose();
    kit = new Kit(textures);
    const current = siteOf(stageId);
    const world = worldOf(stageId);
    garden = buildGarden(kit, treeModels, site, current, { month, blades: quality.blades, wind });
    scene.add(garden.group);
    arranged = mergeByLook(arrange(plan, current, house));
    castShadows(arranged.group);
    scene.add(arranged.group);
    daylight.setLamps(garden.lamps);
    const start = world.mowerStart;
    mower = start
      ? {
          body: buildMower(kit),
          // It goes on from its place, unless the stage changed.
          state: mower?.stage === stageId ? mower.state : { x: start[0], y: start[1], heading: 2.6 },
          stage: stageId,
        }
      : null;
    if (mower) {
      placeMower();
      scene.add(mower.body);
    }
    const drawing = document.createElement("canvas");
    paintMap(drawing, site, current, plants, frame);
    overlay.setMap(drawing);
    setTime();
  };

  const placeMower = (): void => {
    if (!mower) return;
    const { x, y, heading } = mower.state;
    mower.body.position.set(x * M, siteOf(stageId).groundAt(x, y) * M, y * M);
    mower.body.rotation.y = heading;
  };

  // ---------- Frames ----------
  const projected = new THREE.Vector3();
  const showNames = (): void => {
    if (!overlay.namesShown()) return;
    const pose = motion.pose();
    const { clientWidth, clientHeight } = canvas;
    const onScreen = worldOf(stageId).things.flatMap((thing: Thing) => {
      if (!thing.label) return [];
      projected.set(thing.at[0] * M, thing.height * M, thing.at[1] * M).project(camera);
      if (projected.z > 1 || Math.abs(projected.x) > 0.95 || Math.abs(projected.y) > 0.85) return [];
      return [
        {
          name: thing.name,
          x: ((projected.x + 1) / 2) * clientWidth,
          y: ((1 - projected.y) / 2) * clientHeight,
          distance: Math.hypot(thing.at[0] - pose.x, thing.at[1] - pose.z),
        },
      ];
    });
    overlay.setLabels(placeLabels(onScreen, pose.height === undefined ? NAME_REACH : NAME_REACH_FLIGHT));
  };

  const draw = (): void => {
    if (!garden || !daylight || !stats) return;
    const pose = motion.pose();
    camera.position.set(pose.x * M, motion.eye() * M, pose.z * M);
    camera.rotation.set(pose.pitch, pose.yaw, 0);
    garden.ground.follow(camera.position);
    daylight.follow(camera.position);
    const indoors = site.buildings.some((building) => isInside(building, pose.x, pose.z));
    if (house && arranged) setGlass([house.fixed.group, arranged.group], indoors);
    const withShadows = renderer.shadowMap.needsUpdate;
    renderer.render(scene, camera);
    const { calls, triangles } = renderer.info.render;
    if (withShadows) {
      stats.shadowDrawCalls = calls;
      stats.shadowTriangles = triangles;
      // Draw once more, to know the cost of a usual frame.
      dirty = true;
    } else {
      stats.drawCalls = calls;
      stats.triangles = triangles;
    }
    stats.pixelRatio = quality.pixelRatio;
    stats.grassBlades = quality.blades;
    showNames();
    overlay.setPosition((pose.x - frame.x) / frame.width, (pose.z - frame.y) / frame.height, pose.yaw);
  };

  let lastTime: number | null = null;
  const tick = (time: number): void => {
    const elapsed = lastTime === null ? 0 : Math.max(0, (time - lastTime) / 1000);
    lastTime = time;
    if (!loaded) return;
    const seconds = Math.min(0.1, elapsed);
    const pixelRatio = quality.pixelRatio;
    const blades = quality.blades;
    // Without ambient motion, a frame comes only after a change. Its time says nothing.
    const calm = still.matches || quality.still === true;
    if (!calm) measure(elapsed);
    if (quality.pixelRatio !== pixelRatio) resize();
    if (quality.blades !== blades) garden?.ground.setBlades(quality.blades);

    if (motion.step(seconds, controls.input(), motionWorld)) dirty = true;
    if (!calm) {
      wind.value += seconds;
      if (mower) {
        mower.state = stepMower(mower.state, seconds, worldOf(stageId).isLawn, mowerRandom);
        placeMower();
      }
      dirty = true;
    }
    // Draw only on change, to save the battery of a phone.
    if (!dirty) return;
    dirty = false;
    draw();
  };
  const run = (): void => {
    lastTime = null;
    renderer.setAnimationLoop(document.hidden ? null : tick);
    invalidate();
  };

  const abort = new AbortController();
  document.addEventListener("visibilitychange", run, { signal: abort.signal });
  still.addEventListener("change", invalidate, { signal: abort.signal });
  run();

  const load = async (): Promise<void> => {
    const loadedTextures = await loadTextures(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
    if (abort.signal.aborted) return disposeTextures(loadedTextures);
    textures = loadedTextures;
    const selection = selectHouse(plan, site, (stages.length > 0 ? stages.map((s) => s.id) : [stageId]).map(siteOf), home);
    const built = await buildHouse(home, selection, textures.plaster, abort.signal, invalidate);
    if (!built) return;
    if (abort.signal.aborted) return built.dispose();
    house = built;
    castShadows(house.fixed.group);
    scene.add(house.fixed.group);

    const roomLights = coarse ? 4 : 6;
    daylight = createDaylight(renderer, scene, {
      centre: new THREE.Vector3(((area.minX + area.maxX) / 2) * M, 0, ((area.minY + area.maxY) / 2) * M),
      radius: (Math.hypot(area.maxX - area.minX, area.maxY - area.minY) / 2) * M + 2,
      shadowMapSize: coarse ? 2048 : 4096,
      lamps: coarse ? 5 : 8,
      environmentSize: coarse ? 128 : 256,
      rooms: worldOf(stageId)
        .rooms.slice(0, roomLights)
        .map(([x, y]) => new THREE.Vector3(x * M, 2.3, y * M)),
    });

    // Measure before the parts move down to the ground, so that the numbers
    // match the plan.
    const bounds = houseBounds(house);
    rebuild();

    const first = viewpoints[0];
    if (restore?.pose) {
      teleport(restore.pose);
      showFlightTip();
    } else if (first) goToViewpoint(0);
    else {
      const near = site.buildings.length > 0 ? site.buildings.flat() : site.boundary;
      const box = boundsOf(near);
      teleport(startPose({ minX: box.minX, maxX: box.maxX, maxZ: box.maxY }, camera.aspect));
    }

    stats = {
      loadTimeMs: Math.round(performance.now() - startTime),
      triangles: 0,
      drawCalls: 0,
      shadowTriangles: 0,
      shadowDrawCalls: 0,
      pixelRatio: quality.pixelRatio,
      grassBlades: quality.blades,
      failures: house.failures,
      min: bounds.min.toArray(),
      max: bounds.max.toArray(),
    };
    loaded = true;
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
      if (showStage(id)) rebuild();
    },
    getMonth: () => month,
    setMonth(next) {
      if (showMonth(next)) rebuild();
    },
    getHour: () => hour,
    setHour(next) {
      hour = Math.min(23, Math.max(5, next));
      overlay.show({ stage: stageId, month, hour });
      setTime();
    },
    getViewpoints: () => [...viewpoints],
    goToViewpoint,
    getPose: () => motion.pose(),
    setPose(next) {
      motion.teleport(next, motionWorld);
      invalidate();
    },
    getEyeHeight: () => motion.eye(),
    getState: () => ({
      stage: stageId,
      month,
      hour,
      child,
      names: overlay.namesShown(),
      ...(loaded ? { pose: motion.pose() } : {}),
    }),
    setHistory: (canUndo, canRedo) => overlay.setHistory(canUndo, canRedo),
    getMower: () => (mower ? { x: mower.state.x, y: mower.state.y } : null),
    dispose() {
      abort.abort();
      clearTimeout(monthTimer);
      clearTimeout(busyTimer);
      renderer.setAnimationLoop(null);
      resizeObserver.disconnect();
      controls.dispose();
      overlay.dispose();
      if (mower) disposeMower(mower.body);
      garden?.dispose();
      arranged?.dispose();
      house?.dispose();
      daylight?.dispose();
      kit?.dispose();
      treeModels.dispose();
      if (textures) disposeTextures(textures);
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
