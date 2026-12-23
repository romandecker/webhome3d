import { Sky } from "three/examples/jsm/objects/Sky.js";
import { describe, expect, it } from "vitest";
import { REFLECTED_SUN_SIZE } from "./daylight.ts";

/** The largest value that a half float holds. Some phones store larger ones as infinity. */
const HALF_FLOAT_MAX = 65504;

/** The brightest value of the sun disc, from the numbers in the shader of three.js. */
function brightestSun(): number {
  const { fragmentShader } = Sky.SkyShader as { fragmentShader: string };
  const limb = /\( vec3\( ([\d., ]+) \) \+ vec3\( ([\d., ]+) \) \* mu \) \* showSunDisc/.exec(fragmentShader);
  const color = /\( ([\d.]+) \* sundisc \) \* min\( vSunE \* Fex, ([\d.]+) \)/.exec(fragmentShader);
  if (!limb || !color) throw new Error("The sun disc of the three.js sky changed. Check the limit again.");
  const [edge, middle] = [limb[1]!, limb[2]!].map((list) => list.split(",").map(Number));
  return Math.max(...edge!.map((value, i) => value + middle![i]!)) * Number(color[1]) * Number(color[2]);
}

// Software WebGL does not store infinity, so a browser test cannot show this.
describe("the sun disc in the reflected sky", () => {
  it("is too bright for a half float at its real size", () => {
    expect(brightestSun()).toBeGreaterThan(HALF_FLOAT_MAX);
  });

  it("stays far below the limit at the size that the reflection uses", () => {
    expect(brightestSun() / REFLECTED_SUN_SIZE ** 2).toBeLessThan(HALF_FLOAT_MAX / 10);
  });
});
