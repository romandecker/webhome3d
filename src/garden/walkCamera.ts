/**
 * Pure movement maths of the walking camera. Units are plan units (cm).
 * x is plan x, z is plan y. Yaw 0 looks towards -z, the top of the plan.
 */
export interface Pose {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
}

export interface WalkInput {
  /** -1 (back) to 1 (forward). */
  forward: number;
  /** -1 (left) to 1 (right). */
  strafe: number;
  run: boolean;
}

export const EYE_HEIGHT_CM = 160;
export const WALK_SPEED_CM_PER_S = 200;
export const FIELD_OF_VIEW_DEG = 70;
const LOOK_RADIANS_PER_PIXEL = 0.005;
const MAX_PITCH = 1.4;

export function walk(pose: Pose, input: WalkInput, seconds: number): Pose {
  const length = Math.max(1, Math.hypot(input.forward, input.strafe));
  const distance = (WALK_SPEED_CM_PER_S * (input.run ? 2 : 1) * seconds) / length;
  const sin = Math.sin(pose.yaw);
  const cos = Math.cos(pose.yaw);
  return {
    ...pose,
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

/** Outside the house, at the bottom of the plan, so that its whole width shows. */
export function startPose(
  house: { minX: number; maxX: number; maxZ: number },
  aspect: number,
): Pose {
  const halfFov = Math.atan(Math.tan((FIELD_OF_VIEW_DEG / 2) * (Math.PI / 180)) * aspect);
  const distance = (house.maxX - house.minX) / 2 / Math.tan(halfFov) + 100;
  return { x: (house.minX + house.maxX) / 2, z: house.maxZ + distance, yaw: 0, pitch: 0 };
}
