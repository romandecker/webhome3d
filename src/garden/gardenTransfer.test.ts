import { describe, expect, it } from "vitest";
import type { PlanIndex } from "./gardenData.ts";
import { checkImport, exportFileName, exportText, type PlanObjects } from "./gardenTransfer.ts";

const plan: PlanIndex = new Map([["room-1", "room"], ["piece-1", "furniture"], ["wall-1", "wall"]]);
const objects: PlanObjects = {
  rooms: [{ id: "room-1", name: "Lawn" }],
  furniture: [{ id: "piece-1", name: "Table" }],
  walls: [{ id: "wall-1", from: [0, 0], to: [500, 0] }],
};
const stored = JSON.stringify({ version: 1, fences: [{ type: "chainLink", height: 120, lines: [[[0, 0], [10, 0]]] }] });

describe("exportText", () => {
  it("writes the stored data indented, with each point on one line", () => {
    const text = exportText(stored, objects);

    expect(JSON.parse(text)).toEqual(JSON.parse(stored));
    expect(text).toContain('\n  "version": 1,');
    expect(text).toContain("[0, 0]");
  });

  it("keeps data that is not valid JSON, so that the user can repair it", () => {
    expect(exportText("{ not json", objects)).toBe("{ not json");
  });

  it("writes a valid start file with the plan objects for a plan without data", () => {
    const text = exportText(null, objects);

    expect(JSON.parse(text)).toMatchObject({ version: 1, objects: {}, planObjects: objects });
    expect(checkImport(text, plan, null)).toMatchObject({ ok: true, warnings: [] });
  });
});

describe("checkImport", () => {
  it("sees that an exported file changes nothing", () => {
    expect(checkImport(exportText(stored, objects), plan, stored)).toEqual({
      ok: true,
      value: stored,
      warnings: [],
      unchanged: true,
    });
  });

  it("gives all errors of a file", () => {
    const result = checkImport('{ "version": 1, "stages": 1, "lights": 2 }', plan, stored);

    expect(result).toEqual({ ok: false, errors: ["stages: expected a list", "lights: expected a list"] });
  });

  it("gives the warnings of a file that can be imported", () => {
    const result = checkImport('{ "version": 1, "objects": { "gone": {} } }', plan, stored);

    expect(result).toMatchObject({ ok: true, unchanged: false, warnings: ["objects.gone: the object is not in the plan"] });
  });

  it("accepts a byte order mark, as some editors write it", () => {
    expect(checkImport('\ufeff{ "version": 1 }', plan, null)).toMatchObject({ ok: true });
  });

  it("escapes characters that a plan file cannot hold", () => {
    const result = checkImport(JSON.stringify({ version: 1, note: "a\uffffb\u0085" }), plan, null);

    expect(result).toMatchObject({ value: '{"version":1,"note":"a\\uffffb\\u0085"}' });
  });
});

describe("exportFileName", () => {
  it("takes the name of the plan without folder characters", () => {
    expect(exportFileName("/tmp/Haus am See.sh3d")).toBe("Haus am See-garden.json");
    expect(exportFileName('a:b*c?"d".SH3D')).toBe("a-b-c--d--garden.json");
    expect(exportFileName("  .sh3d")).toBe("plan-garden.json");
  });
});
