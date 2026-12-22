/** The plants of a scene and their look in each month. */
import type { GardenData, Plant } from "./gardenData.ts";
import { STANDARD_PLANTS } from "./standardPlants.ts";

export type PlantForm = "cushion" | "grass" | "spike" | "umbel" | "foliage" | "fern" | "shrub" | "tree";

export interface FullPlant extends Plant {
  form: PlantForm;
  height: number;
  width: number;
  leafColor: string;
}

/** For trees and shrubs of a species that the app does not know. */
const GENERIC: Record<string, Plant> = {
  tree: { form: "tree", height: 420, width: 380, leafColor: "#5d8a45", autumnColor: "#c9973a" },
  shrub: { form: "shrub", height: 180, width: 160, leafColor: "#5d8a45", autumnColor: "#b3702f" },
};

/** Standard plants, changed and extended by the garden data. */
export function plantsOf(data: GardenData | null): Map<string, FullPlant> {
  const plants = new Map<string, FullPlant>();
  const names = new Set([...Object.keys(GENERIC), ...Object.keys(STANDARD_PLANTS), ...Object.keys(data?.plants ?? {})]);
  for (const name of names) {
    const plant = { ...GENERIC[name], ...STANDARD_PLANTS[name], ...data?.plants?.[name] };
    if (plant.form && plant.height && plant.width && plant.leafColor) plants.set(name, plant as FullPlant);
  }
  return plants;
}

/** True if the month is in the range, which can go over the new year. */
export function inMonths(month: number, range: [number, number] | undefined): boolean {
  if (!range) return false;
  const [from, to] = range;
  return from <= to ? month >= from && month <= to : month >= from || month <= to;
}

export interface Blend {
  from: string;
  to: string;
  mix: number;
}

/** The leaf colour of a tree or shrub, or null if it is bare. */
export function woodyLeafColor(plant: FullPlant, month: number): Blend | null {
  if (!plant.evergreen && (month <= 3 || month === 12)) return null;
  // Trees that flower in April have no leaves then.
  if (month === 4 && plant.form !== "shrub" && plant.flowerMonths?.[1] === 4) return null;
  const from = month <= 5 && plant.springColor ? plant.springColor : plant.leafColor;
  if (month === 4) return { from, to: "#b5c96a", mix: 0.5 };
  if (month === 5 && !plant.springColor) return { from, to: "#9cc05a", mix: 0.3 };
  if (month >= 10 && !plant.evergreen) {
    const autumn = plant.autumnColor ?? "#c79a3c";
    return { from: autumn, to: "#8a5a33", mix: month === 10 ? 0 : 0.35 };
  }
  return { from, to: from, mix: 0 };
}

export interface PerennialLook {
  /** Share of the full height, 0 to 1. */
  growth: number;
  leafColor: Blend;
  /** Dry winter state. */
  dormant: boolean;
  autumn: boolean;
  earlySpring: boolean;
  flowerColor: string | null;
}

export function perennialLook(plant: FullPlant, month: number): PerennialLook {
  const green = !plant.evergreen;
  const dormant = green && (month <= 2 || month === 12);
  const earlySpring = green && month === 3;
  const autumn = green && month >= 10;
  const growth = dormant ? (plant.form === "grass" ? 0.8 : 0.3) : earlySpring ? 0.3 : month === 4 ? 0.65 : 1;
  const leafColor = dormant
    ? { from: "#a58e62", to: "#a58e62", mix: 0 }
    : { from: plant.leafColor, to: "#b08a4a", mix: autumn ? (month === 10 ? 0.35 : 0.65) : 0 };
  const flowerColor = inMonths(month, plant.flowerMonths) ? (plant.flowerColor ?? null) : null;
  return { growth, leafColor, dormant, autumn, earlySpring, flowerColor };
}
