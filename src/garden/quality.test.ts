import { describe, expect, it } from "vitest";
import { createQualityGovernor, type Quality } from "./quality.ts";

function run(frameSeconds: number, frames: number, pixelRatio = 1.6, blades = 26_000) {
  const state: Quality = { pixelRatio, blades };
  const measure = createQualityGovernor(state);
  for (let i = 0; i < frames; i++) measure(frameSeconds);
  return state;
}

describe("quality governor", () => {
  it("keeps the quality at a good frame rate", () => {
    expect(run(1 / 60, 1000)).toEqual({ pixelRatio: 1.6, blades: 26_000 });
  });

  it("lowers the resolution first, and keeps the grass", () => {
    const state = run(1 / 20, 80);

    expect(state.pixelRatio).toBeCloseTo(1.6 * 0.82);
    expect(state.blades).toBe(26_000);
  });

  it("lowers the grass when the resolution is at its limit", () => {
    const state = run(1 / 20, 80 * 20);

    expect(state.pixelRatio).toBeCloseTo(0.8);
    expect(state.blades).toBeLessThan(26_000);
    expect(state.blades).toBeGreaterThan(5_000);
  });

  it("ignores pauses, such as a hidden page or a rebuild", () => {
    expect(run(2, 500)).toEqual({ pixelRatio: 1.6, blades: 26_000 });
  });

  it("stops the ambient motion on a device that cannot draw it", () => {
    expect(run(0.7, 5).still).toBe(true);
  });

  it("keeps the ambient motion after a few long frames between good ones", () => {
    const state = { pixelRatio: 1.6, blades: 26_000 };
    const measure = createQualityGovernor(state);
    for (let i = 0; i < 40; i++) measure(i % 5 === 0 ? 1 / 60 : 0.7);

    expect(state).not.toHaveProperty("still");
  });
});
