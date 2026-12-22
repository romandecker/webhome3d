/**
 * Garden view (ADR-0014). This module is the only entry to three.js, so the
 * app imports it lazily and Vite puts three.js in a separate chunk.
 */
import * as THREE from "three";
import type { Home } from "sweethome3dts/SweetHome3D";
import { buildHouse } from "./houseBuilder.ts";
import {
  EYE_HEIGHT_CM,
  FIELD_OF_VIEW_DEG,
  look,
  startPose,
  walk,
  type Pose,
} from "./walkCamera.ts";
import { attachWalkControls } from "./walkControls.ts";

export interface GardenViewStats {
  loadTimeMs: number;
  triangles: number;
  drawCalls: number;
  failures: number;
  /** Extent of the house in plan units: x, height, y. */
  min: [number, number, number];
  max: [number, number, number];
}

export interface GardenView {
  /** Resolves when the house is on screen, or when the view is disposed first. */
  ready: Promise<void>;
  /** Null until the house is built. */
  getStats(): GardenViewStats | null;
  getPose(): Pose;
  setPose(pose: Pose): void;
  /** Frees the WebGL context and all GPU memory. */
  dispose(): void;
}

export function openGardenView(container: HTMLElement, home: Home): GardenView {
  const startTime = performance.now();
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const canvas = renderer.domElement;
  canvas.style.cssText = "display:block;width:100%;height:100%;touch-action:none";
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xdfe6ea);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb0aa9e, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(0.5, 1, 0.8);
  scene.add(sun);
  // A flat plain to stand on. Terrain comes later.
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1_000_000, 1_000_000).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0x9aa582 }),
  );
  ground.position.y = -1;
  scene.add(ground);

  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW_DEG, 1, 10, 200_000);
  camera.rotation.order = "YXZ";

  let pose: Pose = { x: 0, z: 0, yaw: 0, pitch: 0 };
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

  let lastTime = performance.now();
  renderer.setAnimationLoop((time) => {
    const seconds = Math.min(0.1, Math.max(0, (time - lastTime) / 1000));
    lastTime = time;
    const input = controls.input();
    if (input.forward !== 0 || input.strafe !== 0) {
      pose = walk(pose, input, seconds);
      dirty = true;
    }
    // Draw only on change, to save the battery of a phone.
    if (!dirty || !stats) return;
    dirty = false;
    camera.position.set(pose.x, EYE_HEIGHT_CM, pose.z);
    camera.rotation.set(pose.pitch, pose.yaw, 0);
    renderer.render(scene, camera);
    stats.drawCalls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
  });

  const abort = new AbortController();
  const ready = buildHouse(home, abort.signal, invalidate).then((house) => {
    if (!house) return;
    if (abort.signal.aborted) {
      disposeObject(house.group);
      return;
    }
    scene.add(house.group);
    const bounds = new THREE.Box3().setFromObject(house.group);
    if (!bounds.isEmpty()) {
      pose = startPose(
        { minX: bounds.min.x, maxX: bounds.max.x, maxZ: bounds.max.z },
        camera.aspect,
      );
    }
    stats = {
      loadTimeMs: Math.round(performance.now() - startTime),
      triangles: 0,
      drawCalls: 0,
      failures: house.failures,
      min: bounds.min.toArray(),
      max: bounds.max.toArray(),
    };
    invalidate();
  });

  return {
    ready,
    getStats: () => (stats ? { ...stats } : null),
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
      disposeObject(scene);
      renderer.dispose();
      // Browsers limit the number of live contexts. Do not wait for the GC.
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}

/** Disposes the geometries, materials and textures below `root`. */
function disposeObject(root: THREE.Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const material = object.material as THREE.Material & { map?: THREE.Texture | null };
    material.map?.dispose();
    material.dispose();
  });
}
