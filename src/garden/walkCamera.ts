/**
 * Pure movement maths of the walking camera. Units are plan units (cm).
 * x is plan x, z is plan y. Yaw 0 looks towards -z, the top of the plan.
 */
import type { Viewpoint } from "./gardenData.ts";

export interface Pose {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  /** Eye height in cm above the floor, for a view from above. Without it, the ground sets it. */
  height?: number;
}

export interface WalkInput {
  /** -1 (back) to 1 (forward). */
  forward: number;
  /** -1 (left) to 1 (right). */
  strafe: number;
  run: boolean;
}

export const EYE_HEIGHT_CM = 166;
export const WALK_SPEED_CM_PER_S = 400;
/** Vertical angle. A phone held upright needs more, to see enough to the sides. */
export function fieldOfView(aspect: number): number {
  return aspect < 1 ? 78 : 65;
}
const LOOK_RADIANS_PER_PIXEL = 0.005;
const MAX_PITCH = 1.4;

export function walk(pose: Pose, input: WalkInput, seconds: number): Pose {
  const length = Math.max(1, Math.hypot(input.forward, input.strafe));
  const distance = (WALK_SPEED_CM_PER_S * (input.run ? 2 : 1) * seconds) / length;
  const sin = Math.sin(pose.yaw);
  const cos = Math.cos(pose.yaw);
  // A step leaves the view from above and lands on the ground.
  const { height: _, ...grounded } = pose;
  return {
    ...grounded,
    x: pose.x + (input.strafe * cos - input.forward * sin) * distance,
    z: pose.z - (input.strafe * sin + input.forward * cos) * distance,
  };
}

/** Turns the view by a drag of `dx`, `dy` screen pixels. */
export function look(pose: Pose, dx: number, dy: number): Pose {
  const pitch = pose.pitch - dy * LOOK_RADIANS_PER_PIXEL;
  return {
    ...pose,
    yaw: pose.yaw - dx * LOOK_RADIANS_PER_PIXEL,
    pitch: Math.min(MAX_PITCH, Math.max(-MAX_PITCH, pitch)),
  };
}

/** The camera at a saved viewpoint. A viewpoint with a height looks down. */
export function viewpointPose(view: Viewpoint): Pose {
  const [dx, dy] = [view.lookAt[0] - view.x, view.lookAt[1] - view.y];
  const yaw = Math.atan2(-dx, -dy);
  const at = { x: view.x, z: view.y, yaw };
  if (view.height === undefined) return { ...at, pitch: -0.05 };
  return { ...at, pitch: -Math.atan2(view.height, Math.hypot(dx, dy)), height: view.height };
}

/** Outside the house, at the bottom of the plan, so that its whole width shows. */
export function startPose(
  house: { minX: number; maxX: number; maxZ: number },
  aspect: number,
): Pose {
  const halfFov = Math.atan(Math.tan((fieldOfView(aspect) / 2) * (Math.PI / 180)) * aspect);
  const distance = (house.maxX - house.minX) / 2 / Math.tan(halfFov) + 100;
  return { x: (house.minX + house.maxX) / 2, z: house.maxZ + distance, yaw: 0, pitch: 0 };
}
