import { describe, expect, it } from "vitest";
import { look, startPose, walk, WALK_SPEED_CM_PER_S } from "./walkCamera.ts";

const origin = { x: 0, z: 0, yaw: 0, pitch: 0 };

describe("walk", () => {
  it("moves north (towards plan top) when facing yaw 0", () => {
    const pose = walk(origin, { forward: 1, strafe: 0, run: false }, 1);

    expect(pose.x).toBeCloseTo(0);
    expect(pose.z).toBeCloseTo(-WALK_SPEED_CM_PER_S);
  });

  it("strafes right and follows the view direction", () => {
    const pose = walk({ ...origin, yaw: Math.PI / 2 }, { forward: 0, strafe: 1, run: false }, 1);

    expect(pose.x).toBeCloseTo(0);
    expect(pose.z).toBeCloseTo(-WALK_SPEED_CM_PER_S);
  });

  it("is not faster diagonally, and running doubles the speed", () => {
    const pose = walk(origin, { forward: 1, strafe: 1, run: true }, 1);

    expect(Math.hypot(pose.x, pose.z)).toBeCloseTo(2 * WALK_SPEED_CM_PER_S);
  });
});

describe("look", () => {
  it("turns right on a drag to the right and limits the pitch", () => {
    const pose = look(origin, 100, -10_000);

    expect(pose.yaw).toBeLessThan(0);
    expect(pose.pitch).toBeLessThan(Math.PI / 2);
    expect(pose.pitch).toBeGreaterThan(0);
  });
});

describe("startPose", () => {
  it("stands south of the house, centred, facing it", () => {
    const pose = startPose({ minX: 0, maxX: 1000, maxZ: 800 }, 0.5);

    expect(pose.x).toBe(500);
    expect(pose.z).toBeGreaterThan(800);
    expect(pose.yaw).toBe(0);
  });

  it("stands further back on a narrow screen", () => {
    const bounds = { minX: 0, maxX: 1000, maxZ: 800 };

    expect(startPose(bounds, 0.5).z).toBeGreaterThan(startPose(bounds, 2).z);
  });
});
