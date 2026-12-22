import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  isInStage,
  parseGardenData,
  resolveByStage,
  type GardenData,
  type PlanIndex,
} from "./gardenData.ts";

const plan: PlanIndex = new Map([
  ["room-1d84", "room"],
  ["pieceOfFurniture-77ab", "furniture"],
  ["pieceOfFurniture-90cd", "furniture"],
  ["wall-1", "wall"],
]);

const stages = [{ id: "moveIn", label: "Zum Einzug" }];

function guideExample(): string {
  const guide = readFileSync(new URL("../../docs/garden-view.md", import.meta.url), "utf8");
  const block = /```json\n(\{\n {2}"version"[\s\S]*?)```/.exec(guide);
  return block![1]!;
}

function parse(data: unknown) {
  return parseGardenData(JSON.stringify(data), plan);
}

function errorsOf(data: unknown): string[] {
  const result = parse(data);
  expect(result.ok).toBe(false);
  return result.ok ? [] : result.errors;
}

function warningsOf(data: unknown): string[] {
  const result = parse(data);
  expect(result.ok ? [] : result.errors).toEqual([]);
  return result.ok ? result.warnings : [];
}

describe("parseGardenData", () => {
  it("accepts the example in the guide without warnings", () => {
    const result = parseGardenData(guideExample(), plan);
    expect(result).toMatchObject({ ok: true, warnings: [] });
  });

  it("accepts a file with only the version", () => {
    expect(parse({ version: 1 })).toEqual({ ok: true, data: { version: 1 }, warnings: [] });
  });

  it("accepts every house, fence, hollow and size field", () => {
    const data: GardenData = {
      version: 1,
      stages,
      site: { boundary: [[0, 0], [1, 0], [1, 1]], streetEdge: 1, surroundings: true },
      terrain: {
        zeroAltitude: 1,
        houseAltitude: 1,
        edgeAltitudes: [[0, 0, 1]],
        hollows: [{ line: [[0, 0], [1, 1]], width: 1, depth: 1, stages: ["moveIn"], name: "a", info: "b" }],
      },
      house: {
        roofs: [{ walls: ["wall-1"], height: 385 }],
        facades: [{ walls: ["wall-1"], color: "#aabbcc" }],
        canopies: [{ outline: [[0, 0], [1, 0], [1, 1]], bottom: 200, top: 250 }],
        solarPanels: [{ outline: [[0, 0], [1, 0], [1, 1]], moduleCount: 4 }],
        chimneys: [{ x: 1, y: 2 }],
      },
      plants: { Neu: { form: "grass", height: 10, width: 10, leafColor: "#000000", flowerMonths: [1, 12] } },
      objects: {
        "room-1d84": { type: "bed", planting: { Neu: 1 }, underplanting: { byStage: { moveIn: { Lavendel: 2 } } }, density: 1 },
        "pieceOfFurniture-77ab": { type: "sandbox", width: { byStage: { moveIn: 200 } }, depth: 200 },
      },
      fences: [{ type: "chainLink", height: 125, lines: [[[0, 0], [1, 1]]], gates: [{ from: [0, 0], to: [1, 1] }], name: "z" }],
      lights: [{ type: "wall", x: 0, y: 0 }],
      viewpoints: [{ name: "a", x: 0, y: 0, lookAt: [1, 1], height: 1900 }],
    };
    expect(warningsOf(data)).toEqual([]);
  });

  it("rejects invalid JSON", () => {
    const result = parseGardenData("{ nope", plan);
    expect(result).toMatchObject({ ok: false, errors: [expect.stringContaining("Invalid JSON")] });
  });

  it.each([{ version: 2 }, { version: "1" }, {}])("rejects the version in %j", (data) => {
    expect(errorsOf(data)).toEqual([expect.stringContaining("version")]);
  });

  it.each([
    ["a list as the top value", []],
    ["stages as text", { version: 1, stages: "moveIn" }],
    ["a stage without label", { version: 1, stages: [{ id: "a" }] }],
    ["a point with one number", { version: 1, site: { boundary: [[1]] } }],
    ["a coordinate as text", { version: 1, lights: [{ type: "spot", x: "1", y: 0 }] }],
    ["a light without position", { version: 1, lights: [{ type: "spot" }] }],
    ["a bad colour", { version: 1, house: { facades: [{ walls: [], color: "red" }] } }],
    ["month 13", { version: 1, plants: { A: { flowerMonths: [1, 13] } } }],
    ["objects as a list", { version: 1, objects: [] }],
    ["a type as number", { version: 1, objects: { "room-1d84": { type: 3 } } }],
    ["a bad value in byStage", { version: 1, objects: { "room-1d84": { density: { byStage: {} , x: 1 } } } }],
    ["a bad byStage value", { version: 1, objects: { "room-1d84": { scale: { byStage: { a: "1" } } } } }],
  ])("rejects %s", (_name, data) => {
    expect(errorsOf(data).length).toBeGreaterThan(0);
  });

  it("names the place of an error", () => {
    expect(errorsOf({ version: 1, lights: [{ type: "spot", x: "1", y: 0 }] })).toEqual([
      "lights[0].x: expected a number",
    ]);
  });

  it("warns about an object ID that is not in the plan", () => {
    expect(warningsOf({ version: 1, objects: { "room-gone": { type: "bed" } } })).toEqual([
      expect.stringContaining("room-gone"),
    ]);
  });

  it("warns about a wall ID that is not in the plan or not a wall", () => {
    const house = { roofs: [{ walls: ["wall-gone", "room-1d84"], height: 1 }] };
    expect(warningsOf({ version: 1, house })).toEqual([
      expect.stringContaining("wall-gone"),
      expect.stringContaining("not a wall"),
    ]);
  });

  it("warns about a new plant that is not complete", () => {
    expect(warningsOf({ version: 1, plants: { Neu: { height: 5 } } })).toEqual([
      expect.stringContaining("a new plant needs"),
    ]);
  });

  it.each([
    ["defaultStage", { defaultStage: "x" }],
    ["object stages", { objects: { "room-1d84": { stages: ["x"] } } }],
    ["a byStage key", { objects: { "room-1d84": { info: { byStage: { x: "a" } } } } }],
    ["light stages", { lights: [{ type: "spot", x: 0, y: 0, stages: ["x"] }] }],
    ["fence stages", { fences: [{ type: "chainLink", height: 1, lines: [], stages: ["x"] }] }],
    ["hollow stages", { terrain: { hollows: [{ line: [], width: 1, depth: 1, stages: ["x"] }] } }],
  ])("warns about an unknown stage in %s", (_name, extra) => {
    expect(warningsOf({ version: 1, stages, ...extra })).toEqual([
      expect.stringContaining('unknown stage "x"'),
    ]);
  });

  it.each([
    ["a planting", { objects: { "room-1d84": { type: "bed", planting: { Unkraut: 1 } } } }, "Unkraut"],
    ["an underplanting", { objects: { "room-1d84": { type: "bed", underplanting: { Unkraut: 1 } } } }, "Unkraut"],
    ["a species", { objects: { "pieceOfFurniture-77ab": { type: "plant", species: "Unkraut" } } }, "Unkraut"],
    ["a plant form", { plants: { Lavendel: { form: "cube" } } }, "cube"],
    ["a type", { objects: { "room-1d84": { type: "pond" } } }, "pond"],
    ["a light type", { lights: [{ type: "laser", x: 0, y: 0 }] }, "laser"],
    ["a fence type", { fences: [{ type: "hedge", height: 1, lines: [] }] }, "hedge"],
    ["a surface", { objects: { "room-1d84": { type: "surface", surface: "sand" } } }, "sand"],
  ])("warns about an unknown value in %s", (_name, extra, value) => {
    expect(warningsOf({ version: 1, ...extra })).toEqual([expect.stringContaining(value)]);
  });

  it.each([
    ["pieceOfFurniture-77ab", "bed"],
    ["room-1d84", "car"],
    ["wall-1", "bed"],
  ])("warns that %s cannot have the type %s", (id, type) => {
    expect(warningsOf({ version: 1, objects: { [id]: { type } } })).toEqual([
      expect.stringContaining("does not fit"),
    ]);
  });
});

describe("stages", () => {
  it("resolves a value by stage", () => {
    const value = { byStage: { moveIn: "concrete", target: "terraceTiles" } };
    expect(resolveByStage(value, "target")).toBe("terraceTiles");
    expect(resolveByStage(value, "other")).toBeUndefined();
    expect(resolveByStage("gravel", "target")).toBe("gravel");
    expect(resolveByStage({ Lavendel: 1 }, "target")).toEqual({ Lavendel: 1 });
    expect(resolveByStage(undefined, "target")).toBeUndefined();
  });

  it("treats an element without stages as part of all stages", () => {
    expect(isInStage({}, "target")).toBe(true);
    expect(isInStage({ stages: ["moveIn"] }, "target")).toBe(false);
    expect(isInStage({ stages: ["moveIn"] }, "moveIn")).toBe(true);
  });
});
