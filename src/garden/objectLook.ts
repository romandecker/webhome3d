/**
 * How a piece of furniture looks in one stage: from the garden data, as a plant
 * guessed from its name, or with its own 3D model (see docs/garden-view.md).
 */
import { FURNITURE_TYPES, isInStage, resolveByStage, type GardenData } from "./gardenData.ts";
import { plantsOf } from "./plants.ts";

export type FurnitureType = (typeof FURNITURE_TYPES)[number];
export type ObjectType = Exclude<FurnitureType, "plant">;

export interface LookPiece {
  id: string;
  name: string;
  catalogId: string | null;
  width: number;
  depth: number;
  isDoorOrWindow: boolean;
}

export type Look =
  | { kind: "hidden" }
  | { kind: "garden"; type: ObjectType; width: number; depth: number }
  | { kind: "plant"; species: string; scale: number }
  | { kind: "model" };

/** Words in other languages or short forms for the species of the standard plants. */
const SPECIES_WORDS: [RegExp, string][] = [
  [/marill|aprikos|apricot/, "Marille"],
  [/ahorn|\bmaple\b/, "Fächerahorn"],
  [/serviceberry|juneberry/, "Felsenbirne"],
  [/\blilac\b/, "Flieder"],
  [/weigela/, "Weigelie"],
  [/deutzia/, "Deutzie"],
  [/dogwood|cornelian|kornelkirsche|dirndl/, "Dirndlstrauch"],
];
const TREE = /\btree\b|baum(?![a-zäöü])/;
const SHRUB = /\b(shrub|bush)\b|(strauch|busch)(?![a-zäöü])/;
const NOT_A_PLANT = /coat|kleider|garderob|christmas|weihnacht/;

export function lookOf(piece: LookPiece, data: GardenData | null, stage: string, outdoor: boolean): Look {
  const entry = data?.objects?.[piece.id];
  if (entry) {
    if (!isInStage(entry, stage)) return { kind: "hidden" };
    const type = resolveByStage(entry.type, stage);
    if (type === "plant") {
      return {
        kind: "plant",
        species: entry.species ?? speciesOf(piece, data) ?? "tree",
        scale: resolveByStage(entry.scale, stage) ?? 1,
      };
    }
    if ((FURNITURE_TYPES as readonly string[]).includes(type ?? "")) {
      return {
        kind: "garden",
        type: type as ObjectType,
        width: resolveByStage(entry.width, stage) ?? piece.width,
        depth: resolveByStage(entry.depth, stage) ?? piece.depth,
      };
    }
  }
  // Indoors, "maple" is more likely a kind of wood than a tree.
  if (!outdoor || piece.isDoorOrWindow) return { kind: "model" };
  const species = speciesOf(piece, data);
  return species ? { kind: "plant", species, scale: 1 } : { kind: "model" };
}

/** The tree or shrub that the name or the catalog ID names, if any. */
function speciesOf(piece: LookPiece, data: GardenData | null): string | null {
  const catalog = (piece.catalogId ?? "").replace(/^.*#/, "").replace(/([a-z])(?=[A-Z])/g, "$1 ").replace(/[_.-]/g, " ");
  const text = `${piece.name} ${catalog}`.toLowerCase();
  if (NOT_A_PLANT.test(text)) return null;
  for (const [name, plant] of plantsOf(data)) {
    const woody = plant.form === "tree" || plant.form === "shrub";
    if (woody && name !== "tree" && name !== "shrub" && text.includes(name.toLowerCase())) return name;
  }
  const word = SPECIES_WORDS.find(([pattern]) => pattern.test(text));
  if (word) return word[1];
  return SHRUB.test(text) ? "shrub" : TREE.test(text) ? "tree" : null;
}
