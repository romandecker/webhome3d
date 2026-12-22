import { describe, expect, it } from "vitest";
import type { GardenData } from "./gardenData.ts";
import { lookOf, type LookPiece } from "./objectLook.ts";

const piece = (name: string, values: Partial<LookPiece> = {}): LookPiece => ({
  id: "p1",
  name,
  catalogId: null,
  width: 100,
  depth: 80,
  isDoorOrWindow: false,
  ...values,
});

const data = (entry: NonNullable<GardenData["objects"]>[string]): GardenData => ({
  version: 1,
  objects: { p1: entry },
});

const look = (subject: LookPiece, garden: GardenData | null = null, stage = "a", outdoor = true) =>
  lookOf(subject, garden, stage, outdoor);

describe("lookOf", () => {
  it("uses the type of the garden data with the size of the plan object", () => {
    expect(look(piece("Kiste"), data({ type: "shed" }))).toEqual({
      kind: "garden",
      type: "shed",
      width: 100,
      depth: 80,
    });
  });

  it("takes type and size of the current stage", () => {
    const garden = data({
      type: { byStage: { a: "sandbox", b: "trampoline" } },
      width: { byStage: { a: 200 } },
    });

    expect(look(piece("x"), garden, "a")).toMatchObject({ type: "sandbox", width: 200, depth: 80 });
    expect(look(piece("x"), garden, "b")).toMatchObject({ type: "trampoline", width: 100 });
  });

  it("hides an object outside its stages", () => {
    expect(look(piece("x"), data({ type: "shed", stages: ["b"] }))).toEqual({ kind: "hidden" });
  });

  it("draws a plant of the data with its species and scale", () => {
    const garden = data({ type: "plant", species: "Flieder", scale: { byStage: { a: 0.5 } } });

    expect(look(piece("x"), garden)).toEqual({ kind: "plant", species: "Flieder", scale: 0.5 });
  });

  it("guesses the species of a plant entry from the name", () => {
    expect(look(piece("Marillenbaum"), data({ type: "plant" }))).toMatchObject({ species: "Marille" });
  });

  it.each([
    ["Apfelbaum", "tree"],
    ["Small tree", "tree"],
    ["Strauch 2", "shrub"],
    ["Japanese maple", "Fächerahorn"],
    ["Felsenbirne (Platzhalter)", "Felsenbirne"],
    ["Lilac", "Flieder"],
  ])("draws %s outdoors as a seasonal plant", (name, species) => {
    expect(look(piece(name))).toEqual({ kind: "plant", species, scale: 1 });
  });

  it("guesses from the catalog ID", () => {
    expect(look(piece("Object 3", { catalogId: "eTeks#tree" }))).toMatchObject({ kind: "plant" });
  });

  it("shows the 3D model of all other objects", () => {
    for (const name of ["Sofa", "Street lamp", "Coat tree", "Baumhaus"]) {
      expect(look(piece(name)), name).toEqual({ kind: "model" });
    }
  });

  it("does not guess indoors or for doors", () => {
    expect(look(piece("Ahorn Kommode"), null, "a", false)).toEqual({ kind: "model" });
    expect(look(piece("Tree door", { isDoorOrWindow: true }))).toEqual({ kind: "model" });
  });

  it("shows the model if the stage has no type", () => {
    expect(look(piece("x"), data({ type: { byStage: { b: "shed" } } }))).toEqual({ kind: "model" });
  });
});
