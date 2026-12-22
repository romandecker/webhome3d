import { describe, expect, it } from "vitest";
import { groundOf, type GroundRoom } from "./roomGround.ts";

const room = (values: Partial<GroundRoom> = {}): GroundRoom => ({
  name: "",
  textureName: null,
  floorColor: null,
  floorVisible: true,
  ...values,
});
const outdoors = { indoor: false, atHouse: false };
const atHouse = { indoor: false, atHouse: true };

describe("groundOf", () => {
  it("keeps indoor rooms at floor level", () => {
    expect(groundOf(room(), undefined, "a", { indoor: true, atHouse: false })).toEqual({ kind: "indoor" });
  });

  it("hides a room outside its stages", () => {
    expect(groundOf(room(), { type: "surface", surface: "gravel", stages: ["b"] }, "a", outdoors)).toEqual({
      kind: "none",
    });
  });

  it("paints the surface of the stage", () => {
    const entry = { type: "surface", surface: { byStage: { a: "crushedStone", b: "paving" } } };

    expect(groundOf(room(), entry, "b", outdoors)).toEqual({ kind: "paint", paint: "paving" });
    expect(groundOf(room(), entry, "c", outdoors)).toEqual({ kind: "none" });
  });

  it("raises concrete and tiles at the house to a slab", () => {
    expect(groundOf(room(), { type: "surface", surface: "concrete" }, "a", atHouse)).toEqual({
      kind: "slab",
      surface: "concrete",
      top: -10,
    });
    expect(groundOf(room(), { type: "surface", surface: "terraceTiles" }, "a", atHouse)).toMatchObject({
      top: -2,
    });
    expect(groundOf(room(), { type: "surface", surface: "slabs" }, "a", atHouse)).toMatchObject({
      kind: "paint",
    });
    expect(groundOf(room(), { type: "surface", surface: "concrete" }, "a", outdoors)).toMatchObject({
      kind: "paint",
    });
  });

  it("gives a bed its planting mix", () => {
    const entry = { type: "bed", planting: { Lavendel: 2 }, density: 1.5 };

    expect(groundOf(room(), entry, "a", outdoors)).toEqual({
      kind: "bed",
      planting: { Lavendel: 2 },
      underplanting: {},
      density: 1.5,
    });
  });

  it("does not paint the room of a hollow", () => {
    expect(groundOf(room({ floorColor: 0x88aa88 }), { stages: ["a"] }, "a", outdoors)).toEqual({ kind: "none" });
  });

  it.each([
    [room({ textureName: "Grass" }), { kind: "paint", paint: "lawn" }],
    [room({ name: "Rasen" }), { kind: "paint", paint: "lawn" }],
    [room({ textureName: "Pebbles" }), { kind: "paint", paint: "gravel" }],
    [room({ name: "Baumscheibe", floorColor: 0x9c8a66 }), { kind: "paint", paint: "mulch" }],
    [room({ textureName: "Wooden floor" }), { kind: "floor" }],
    [room({ floorColor: 0xd8c7a3 }), { kind: "paint", paint: { color: 0xd8c7a3 } }],
    [room({ floorVisible: false, textureName: "Grass" }), { kind: "none" }],
    [room(), { kind: "paint", paint: "lawn" }],
  ])("chooses the ground of a room without garden data (%#)", (subject, ground) => {
    expect(groundOf(subject, undefined, "a", outdoors)).toEqual(ground);
  });
});
