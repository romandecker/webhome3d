import { describe, expect, it } from "vitest";
import { createMotion, type MotionWorld } from "./motion.ts";
import { WALK_SPEED_CM_PER_S } from "./walkCamera.ts";

const still = { forward: 0, strafe: 0, turn: 0, run: false };
const forward = { ...still, forward: 1 };

const open: MotionWorld = {
  move: (_, to) => to,
  groundAt: () => 0,
  eyeHeight: 166,
};

function run(motion: ReturnType<typeof createMotion>, input: typeof still, seconds: number, world = open) {
  for (let i = 0; i < seconds * 50; i++) motion.step(0.02, input, world);
}

describe("motion", () => {
  it("starts and stops gently, and reaches the walking speed", () => {
    const motion = createMotion();
    motion.teleport({ x: 0, z: 0, yaw: 0, pitch: 0 }, open);

    motion.step(0.02, forward, open);
    expect(-motion.pose().z).toBeLessThan(WALK_SPEED_CM_PER_S * 0.02 * 0.5);

    run(motion, forward, 1);
    const before = motion.pose().z;
    run(motion, forward, 1);
    expect(before - motion.pose().z).toBeCloseTo(WALK_SPEED_CM_PER_S, -1);
    run(motion, still, 1);
    expect(motion.step(0.02, still, open)).toBe(false);
  });

  it("follows the ground with the eyes", () => {
    const motion = createMotion();
    motion.teleport({ x: 0, z: 0, yaw: 0, pitch: 0 }, open);
    expect(motion.eye()).toBe(166);

    run(motion, still, 2, { ...open, groundAt: () => -40, eyeHeight: 100 });

    expect(motion.eye()).toBeCloseTo(60, 0);
  });

  it("walks to a tapped place, and a key press stops that", () => {
    const motion = createMotion();
    motion.teleport({ x: 0, z: 0, yaw: 0, pitch: 0 }, open);

    motion.walkTo(300, 0);
    run(motion, still, 2);
    expect(motion.pose().x).toBeCloseTo(300, -1.5);

    motion.walkTo(900, 0);
    run(motion, forward, 0.5);
    run(motion, still, 3);
    expect(motion.pose().x).toBeLessThan(400);
  });

  it("jumps and lands again", () => {
    const motion = createMotion();
    motion.teleport({ x: 0, z: 0, yaw: 0, pitch: 0 }, open);

    motion.jump();
    run(motion, still, 0.3);
    expect(motion.eye()).toBeGreaterThan(200);
    run(motion, still, 1);
    expect(motion.eye()).toBe(166);
  });

  it("keeps the height of a view from above, and lands on a place", () => {
    const motion = createMotion();
    const walls = { ...open, move: (): [number, number] => [0, 0] };
    motion.teleport({ x: 0, z: 0, yaw: 0, pitch: -1, height: 2000 }, walls);

    run(motion, forward, 1, walls);
    expect(motion.pose().z).toBeLessThan(-500);
    expect(motion.eye()).toBe(2000);

    motion.land(100, 200, open);
    expect(motion.pose()).toMatchObject({ x: 100, z: 200 });
    expect(motion.pose().height).toBeUndefined();
    expect(motion.eye()).toBe(166);
  });

  it("keeps the view from above inside the walking area", () => {
    const motion = createMotion();
    const fenced = { ...open, limit: (_: unknown, to: [number, number]): [number, number] => [to[0], Math.max(to[1], -100)] };
    motion.teleport({ x: 0, z: 0, yaw: 0, pitch: -1, height: 2000 }, fenced);

    run(motion, forward, 2, fenced);
    expect(motion.pose().z).toBe(-100);
  });

  it("limits the height of the view from above", () => {
    const motion = createMotion();
    motion.teleport({ x: 0, z: 0, yaw: 0, pitch: -1, height: 2000 }, open);

    for (let i = 0; i < 100; i++) motion.zoom(1);
    expect(motion.pose().height).toBe(4500);
  });

  it("climbs and sinks with a swipe, but only in the view from above", () => {
    const motion = createMotion();
    motion.teleport({ x: 0, z: 0, yaw: 0, pitch: -1, height: 2000 }, open);

    motion.climb(50);
    expect(motion.pose().height).toBeGreaterThan(2300);
    motion.climb(-50);
    expect(motion.pose().height).toBeCloseTo(2000);
    motion.climb(-5000);
    expect(motion.pose().height).toBe(400);

    motion.land(0, 0, open);
    motion.climb(50);
    expect(motion.pose().height).toBeUndefined();
  });
});
