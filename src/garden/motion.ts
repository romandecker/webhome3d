/** How the visitor moves over time: walking, tap to walk, jumping and the view from above. */
import type { Point } from "./gardenData.ts";
import { walk, type Pose, type WalkInput } from "./walkCamera.ts";

export interface MotionInput extends WalkInput {
  /** -1 (left) to 1 (right), from the keys. */
  turn: number;
}

export interface MotionWorld {
  /** The place after a step, with walls and objects in the way. */
  move(from: Point, to: Point): Point;
  /** The place after a step of the view from above, which only the edge of the area stops. */
  limit?(from: Point, to: Point): Point;
  groundAt(x: number, y: number): number;
  /** Eye height above the floor, in cm. */
  eyeHeight: number;
}

const TAP_SPEED = 550;
/** Speed of the view from above, as a factor. */
const FLIGHT_SPEED = 3;
const TURN_PER_SECOND = 1.7;
const JUMP_SPEED = 360;
const GRAVITY = 1100;
const FLIGHT_HEIGHTS = [400, 4500] as const;
/** A swipe of about 400 pixels goes from the lowest to the highest view from above. */
const CLIMB_PER_PIXEL = 0.006;

export function createMotion() {
  let pose: Pose = { x: 0, z: 0, yaw: 0, pitch: 0 };
  let eye = 0;
  const velocity = { x: 0, z: 0 };
  const jump = { height: 0, speed: 0 };
  let target: Point | null = null;

  const eyeOf = (world: MotionWorld): number => pose.height ?? world.groundAt(pose.x, pose.z) + world.eyeHeight;
  const teleport = (next: Pose, world: MotionWorld): void => {
    target = null;
    velocity.x = velocity.z = jump.height = jump.speed = 0;
    pose = { ...next };
    eye = eyeOf(world);
  };

  /** Changes the height of the view from above by a factor. */
  const scaleHeight = (factor: number): void => {
    if (pose.height === undefined) return;
    const [low, high] = FLIGHT_HEIGHTS;
    pose.height = Math.min(high, Math.max(low, pose.height * factor));
  };

  return {
    pose: (): Pose => ({ ...pose }),
    /** Height of the camera above the floor, in cm. */
    eye: (): number => eye + jump.height,
    teleport,
    /** Turns or tilts the view. */
    turn(next: (pose: Pose) => Pose): void {
      pose = next(pose);
    },
    walkTo(x: number, z: number): void {
      target = [x, z];
    },
    jump(): void {
      if (pose.height === undefined && jump.height === 0) jump.speed = JUMP_SPEED;
    },
    /** Ends the view from above at a place on the ground. */
    land(x: number, z: number, world: MotionWorld): void {
      const { height: _, ...grounded } = pose;
      teleport({ ...grounded, x, z, pitch: -0.08 }, world);
    },
    /** Moves the view from above up (1) or down (-1). */
    zoom(direction: number): void {
      scaleHeight(1 + Math.sign(direction) * 0.08);
    },
    /** Moves the view from above up by a swipe of so many pixels, or down if negative. */
    climb(pixels: number): void {
      scaleHeight(Math.exp(pixels * CLIMB_PER_PIXEL));
    },
    /** Advances by `seconds`. Returns false if nothing moved. */
    step(seconds: number, input: MotionInput, world: MotionWorld): boolean {
      const before = { ...pose, eye: eye + jump.height };
      if (input.turn !== 0) pose.yaw -= input.turn * TURN_PER_SECOND * seconds;

      const flying = pose.height !== undefined;
      const pushed = Math.hypot(input.forward, input.strafe) > 0.05;
      if (pushed) target = null;
      const wanted = pushed
        ? walk({ x: 0, z: 0, yaw: pose.yaw, pitch: 0 }, input, flying ? FLIGHT_SPEED : 1)
        : { x: 0, z: 0 };
      // Gentle start and stop.
      const blend = 1 - Math.exp(-seconds * 11);
      velocity.x += (wanted.x - velocity.x) * blend;
      velocity.z += (wanted.z - velocity.z) * blend;

      let dx = 0;
      let dz = 0;
      if (target) {
        const [a, b] = [target[0] - pose.x, target[1] - pose.z];
        const distance = Math.hypot(a, b);
        if (distance < 15) target = null;
        else {
          const step = Math.min(distance, TAP_SPEED * seconds);
          [dx, dz] = [(a / distance) * step, (b / distance) * step];
        }
      } else if (Math.hypot(velocity.x, velocity.z) > 2) [dx, dz] = [velocity.x * seconds, velocity.z * seconds];
      else if (!pushed) velocity.x = velocity.z = 0;

      if (dx !== 0 || dz !== 0) {
        const to: Point = [pose.x + dx, pose.z + dz];
        const from: Point = [pose.x, pose.z];
        const [x, z] = flying ? (world.limit?.(from, to) ?? to) : world.move(from, to);
        // Something stops the walk to the tapped place.
        if (target && Math.hypot(x - pose.x, z - pose.z) < 0.2) target = null;
        pose.x = x;
        pose.z = z;
      }

      const height = eyeOf(world);
      eye += (height - eye) * Math.min(1, seconds * 7);
      if (Math.abs(height - eye) < 0.3) eye = height;
      if (jump.height > 0 || jump.speed > 0) {
        jump.height += jump.speed * seconds;
        jump.speed -= GRAVITY * seconds;
        if (jump.height <= 0) jump.height = jump.speed = 0;
      }
      return (
        pose.x !== before.x || pose.z !== before.z || pose.yaw !== before.yaw || eye + jump.height !== before.eye
      );
    },
  };
}
