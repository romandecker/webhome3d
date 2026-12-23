import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";
import { beforeAll, describe, expect, it } from "vitest";
import { parseGardenData } from "../src/garden/gardenData.ts";
import { GARDEN, HOME_XML, planZip } from "./fixtures.ts";
import { convertPlan, type Conversion } from "./gardenConversion.ts";
import { parseXml, readPlan } from "./planXml.ts";

let conversion: Conversion;
let zip: JSZip;
let xml: string;
let counter = 0;

beforeAll(async () => {
  conversion = await convertPlan(planZip(), JSON.stringify(GARDEN), (tag) => `${tag}-new${++counter}`);
  zip = new JSZip(conversion.plan);
  xml = zip.file("Home.xml")!.asText();
});

const statusOf = (source: string): string | undefined =>
  conversion.entries.find((entry) => entry.source === source)?.status;
const piece = (name: string) => readPlan(xml).pieces.find((p) => p.name === name)!;
const roomNamed = (name: string) => readPlan(xml).rooms.find((r) => r.name === name)!;

describe("the new plan file", () => {
  it("has no old serialized Home entry", () => {
    expect(Object.keys(zip.files)).not.toContain("Home");
    expect(zip.file("0")!.asText()).toBe("content");
  });

  it("keeps the text of every old line", () => {
    const changed = HOME_XML.split("\n").filter((line) => !xml.includes(line));
    expect(changed).toEqual([expect.stringContaining("<compass ")]);
  });

  it("gets the location of garten.json, and keeps the north direction", () => {
    const { compass } = readPlan(xml);
    expect(compass!.latitude).toBeCloseTo(Math.PI / 4);
    expect(compass!.longitude).toBeCloseTo((10 * Math.PI) / 180);
    expect(compass!.northDirection).toBeCloseTo(Math.PI / 6);
  });

  it("holds the garden data without warnings", () => {
    const root = parseXml(xml);
    const property = root.querySelector('property[name="webhome3d.gardenData"]')!;
    expect(parseGardenData(property.getAttribute("value")!, readPlan(xml).index)).toEqual({
      ok: true,
      data: conversion.data,
      warnings: [],
    });
  });

  it("has a content entry and a digest for each new model and icon", () => {
    const models = [...xml.matchAll(/ (?:model|icon)='(\d+)'/g)].map((match) => match[1]!);
    expect(models).toHaveLength(4);
    for (const name of models) {
      const digest = createHash("sha1").update(zip.file(name)!.asNodeBuffer()).digest("base64");
      expect(zip.file("ContentDigests")!.asText()).toContain(`Name: ${name}\nSHA-1-Digest: ${digest}\n`);
    }
  });

  it("adds the missing objects", () => {
    expect(piece("Auto")).toMatchObject({ x: 700, y: 200, width: 412, depth: 180 });
    expect(piece("Auto").angle).toBeCloseTo((3 * Math.PI) / 2);
    // The position in garten.json is the seat corner, not the centre of the L.
    expect(piece("Lounge").x).toBeLessThan(200);
    expect(piece("Lounge").y).toBe(600);
    expect(roomNamed("Vorplatz").points).toHaveLength(4);
  });

  it("puts new floors over the lawn and under the beds", () => {
    expect(readPlan(xml).rooms.map((room) => room.name)).toEqual(["", "Rasen", "Vorplatz", "Beet", "Sickermulde"]);
  });
});

describe("the garden data", () => {
  it("has English stages", () => {
    expect(conversion.data.stages!.map((stage) => stage.id)).toEqual(["moveIn", "target"]);
    expect(conversion.data.defaultStage).toBe("target");
  });

  it("links rooms and objects by ID", () => {
    expect(conversion.data.objects!["room-bed"]).toEqual({
      type: "bed",
      stages: ["target"],
      planting: { Lavendel: 2 },
      underplanting: { Testkraut: 1 },
      density: 1,
      info: "Ein Beet.",
    });
    expect(conversion.data.objects!["pieceOfFurniture-tree"]).toMatchObject({
      type: "plant",
      species: "Marille",
      scale: { byStage: { moveIn: 0.5, target: 1 } },
    });
  });

  it("gives one object for two entries a value in each stage", () => {
    expect(conversion.data.objects!["pieceOfFurniture-play"]).toEqual({
      stages: ["moveIn", "target"],
      type: { byStage: { moveIn: "sandbox", target: "trampoline" } },
      info: { byStage: { moveIn: "Sand.", target: "Sprung." } },
      width: { byStage: { moveIn: 200 } },
      depth: { byStage: { moveIn: 200 } },
    });
  });

  it("gives a new room its surface by stage", () => {
    expect(conversion.data.objects![roomNamed("Vorplatz").id]).toMatchObject({
      type: "surface",
      surface: { byStage: { moveIn: "crushedStone", target: "paving" } },
      info: { byStage: { moveIn: "Schotter.", target: "Pflaster." } },
    });
  });

  it("holds hollows, house parts, fences, lights and viewpoints in centimetres", () => {
    const { data } = conversion;
    expect(data.terrain!.hollows).toEqual([
      { line: [[750, 500], [750, 700]], width: 90, depth: 20, name: "Sickermulde", stages: ["target"] },
    ]);
    expect(data.objects!["room-ditch"]).toEqual({ stages: ["target"] });
    expect(data.house).toMatchObject({
      roofs: [{ walls: ["wall-north"], height: 350 }],
      facades: [{ walls: ["wall-north"], color: "#ffffff" }],
      canopies: [{ bottom: 250, top: 300 }],
      solarPanels: [{ moduleCount: 8 }],
      chimneys: [{ x: 50, y: 60 }],
    });
    expect(data.fences![0]).toMatchObject({ type: "chainLink", height: 125, gates: [{ from: [10, 0], to: [50, 0] }] });
    expect(data.lights).toEqual([{ type: "bollard", x: 1, y: 2, stages: ["target"] }]);
    expect(data.viewpoints![0]!.height).toBe(1900);
    expect(data.site!.streetEdge).toBe(2);
  });

  it("keeps only plants that differ from the standard plants", () => {
    expect(Object.keys(conversion.data.plants!)).toEqual(["Testkraut"]);
  });
});

describe("the report", () => {
  it("lists every old entry with what happened to it", () => {
    const expected = {
      titel: "dropped",
      stand: "dropped",
      norden: "dropped",
      breite: "moved",
      laenge: "moved",
      grundstueck: "moved",
      gelaende: "moved",
      "haus.baukoerper/house": "moved",
      "haus.vordaecher/porch": "moved",
      "haus.photovoltaik": "moved",
      "haus.kamin": "moved",
      "haus.oeffnungen": "dropped",
      "haus.innenwaende": "dropped",
      "pflanzen._hinweis": "dropped",
      "pflanzen/Lavendel": "dropped",
      "pflanzen/Testkraut": "moved",
      "flaechen/vorplatz": "added",
      "flaechen/sickermulde": "moved",
      "beete/beet": "linked",
      "objekte/marille": "linked",
      "objekte/sandkiste": "linked",
      "objekte/trampolin": "linked",
      "objekte/lounge": "added",
      "objekte/auto": "added",
      "zaeune/zaun": "moved",
      "leuchten/0": "moved",
      "blickpunkte/0": "moved",
    };
    expect(Object.fromEntries(Object.keys(expected).map((source) => [source, statusOf(source)]))).toEqual(expected);
    expect(conversion.entries).toHaveLength(Object.keys(expected).length);
  });

  it("reports comments and fields that it does not use, at every level", async () => {
    const [vorplatz] = GARDEN.flaechen!;
    const garden = { ...GARDEN, flaechen: [{ ...vorplatz!, breite: 5, _hinweis: "x" }] };
    const result = await convertPlan(planZip(), JSON.stringify(garden));
    expect(result.report).toContain("flaechen/vorplatz._hinweis: comment");
    expect(result.report).toContain("flaechen/vorplatz.breite: only a hollow");
  });

  it.each([
    ["a hollow without a line", { flaechen: [{ id: "m", art: "mulde", breite: 1, tiefe: 1 }] }, "flaechen/m"],
    ["a bed without an outline", { beete: [{ id: "b" }] }, "beete/b"],
  ])("stops at %s", async (_name, part, source) => {
    const garden = JSON.stringify({ ...GARDEN, ...part });
    await expect(convertPlan(planZip(), garden)).rejects.toThrow(source);
  });

  it("warns when the plan has no lawn room", async () => {
    const plan = planZip(HOME_XML.replace("name='Rasen'", "name='Wiese'"));
    const result = await convertPlan(plan, JSON.stringify(GARDEN));
    expect(result.notes).toContainEqual(expect.stringContaining("no lawn room"));
  });

  it("lists plan objects without an entry", () => {
    expect(conversion.untouched).toEqual([
      expect.stringContaining("(no name)"),
      expect.stringContaining('"Rasen"'),
      expect.stringContaining('"Straße"'),
    ]);
  });

  it("names a field that the conversion does not know", async () => {
    const garden = { ...GARDEN, leuchten: [{ typ: "poller", x: 1, y: 2, farbe: "rot" }] };
    const result = await convertPlan(planZip(), JSON.stringify(garden));
    expect(result.report).toContain("leuchten/0.farbe: unknown field");
  });
});

describe("the script", () => {
  const script = fileURLToPath(new URL("./convertGarden.ts", import.meta.url));

  // Each run starts a Node process, which is slow on the deploy machine.
  it("writes a new file and never overwrites one", { timeout: 30_000 }, () => {
    const folder = mkdtempSync(join(tmpdir(), "garden-"));
    const plan = join(folder, "plan.sh3d");
    const garden = join(folder, "garten.json");
    const output = join(folder, "new.sh3d");
    const original = planZip();
    writeFileSync(plan, original);
    writeFileSync(garden, JSON.stringify(GARDEN));
    const run = (...args: string[]) => execFileSync(process.execPath, [script, ...args], { stdio: "pipe" });

    run(plan, garden, output);
    const first = readFileSync(output);

    expect(() => run(plan, garden, output)).toThrow(/Refusing to overwrite/);
    expect(() => run(plan, garden, plan)).toThrow(/Refusing to overwrite/);
    expect(() => run(plan, garden, join(folder, "other.sh3d"), garden)).toThrow(/Refusing/);
    expect(readFileSync(output)).toEqual(first);
    expect(readFileSync(plan)).toEqual(original);
    expect(readFileSync(garden, "utf8")).toBe(JSON.stringify(GARDEN));
  });

  it("refuses a plan that already has garden data", async () => {
    await expect(convertPlan(conversion.plan, JSON.stringify(GARDEN))).rejects.toThrow("already has garden data");
  });
});
