/**
 * Garden data version 1: types, parser and checks. The format is described in
 * docs/garden-view.md.
 *
 * This module must not import three.js or the engine. The main bundle and the
 * conversion script use it.
 */
import { STANDARD_PLANTS } from "./standardPlants.ts";

export type Point = [number, number];
export type ByStage<T> = T | { byStage: Record<string, T> };

export const PLANT_FORMS = [
  "cushion", "grass", "spike", "umbel", "foliage", "fern", "shrub", "tree",
] as const;
export const ROOM_TYPES = ["bed", "surface"] as const;
export const FURNITURE_TYPES = [
  "plant", "shed", "raisedBed", "sandbox", "trampoline", "clothesDryer",
  "mowerStation", "heatPump", "cover", "diningTable", "lounge", "car",
] as const;
export const SURFACES = [
  "gravel", "crushedStone", "paving", "slabs", "terraceTiles", "concrete",
] as const;
export const LIGHT_TYPES = ["spot", "wall", "bollard", "uplight"] as const;
export const FENCE_TYPES = ["chainLink"] as const;

export interface Stage {
  id: string;
  label: string;
}

export interface Plant {
  form?: string;
  height?: number;
  width?: number;
  leafColor?: string;
  flowerColor?: string;
  flowerMonths?: [number, number];
  evergreen?: boolean;
  autumnColor?: string;
  springColor?: string;
  fruitColor?: string;
  fruitMonths?: [number, number];
}

export interface StagedElement {
  stages?: string[];
}

export interface ObjectEntry extends StagedElement {
  type?: ByStage<string>;
  info?: ByStage<string>;
  surface?: ByStage<string>;
  planting?: ByStage<Record<string, number>>;
  underplanting?: ByStage<Record<string, number>>;
  density?: number;
  species?: string;
  scale?: ByStage<number>;
  width?: ByStage<number>;
  depth?: ByStage<number>;
}

export interface Hollow extends StagedElement {
  line: Point[];
  width: number;
  depth: number;
  name?: string;
  info?: string;
}

export interface Fence extends StagedElement {
  type: string;
  height: number;
  lines: Point[][];
  gates?: { from: Point; to: Point }[];
  name?: string;
  info?: string;
}

export interface Light extends StagedElement {
  type: string;
  x: number;
  y: number;
}

export interface Viewpoint {
  name: string;
  x: number;
  y: number;
  lookAt: Point;
  height?: number;
}

export interface House {
  roofs?: { walls: string[]; height: number }[];
  facades?: { walls: string[]; color: string }[];
  canopies?: { outline: Point[]; bottom: number; top: number }[];
  solarPanels?: { outline: Point[]; moduleCount: number }[];
  chimneys?: { x: number; y: number }[];
}

export interface GardenData {
  version: 1;
  stages?: Stage[];
  defaultStage?: string;
  site?: { boundary?: Point[]; streetEdge?: number; surroundings?: boolean };
  terrain?: {
    zeroAltitude?: number;
    houseAltitude?: number;
    edgeAltitudes?: [number, number, number][];
    hollows?: Hollow[];
  };
  house?: House;
  plants?: Record<string, Plant>;
  objects?: Record<string, ObjectEntry>;
  fences?: Fence[];
  lights?: Light[];
  viewpoints?: Viewpoint[];
}

export type PlanObjectKind = "room" | "furniture" | "wall";

/** The object IDs of a plan, so that the checks do not need the engine. */
export type PlanIndex = ReadonlyMap<string, PlanObjectKind>;

export type ParseResult =
  | { ok: true; data: GardenData; warnings: string[] }
  | { ok: false; errors: string[] };

export function parseGardenData(text: string, plan: PlanIndex): ParseResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { ok: false, errors: [`Invalid JSON: ${(error as Error).message}`] };
  }
  if (!isRecord(value)) return { ok: false, errors: ["garden data: expected an object"] };
  if (value["version"] !== 1) {
    return { ok: false, errors: [`version: unknown version ${JSON.stringify(value["version"])}`] };
  }
  const errors: string[] = [];
  gardenDataSchema(value, "", errors);
  if (errors.length > 0) return { ok: false, errors };
  const data = value as unknown as GardenData;
  return { ok: true, data, warnings: warningsFor(data, plan) };
}

/** The value of a field in one stage. */
export function resolveByStage<T>(
  value: ByStage<T> | undefined,
  stageId: string,
): T | undefined {
  return isByStage(value) ? value.byStage[stageId] : (value as T | undefined);
}

export function isInStage(element: StagedElement, stageId: string): boolean {
  return element.stages === undefined || element.stages.includes(stageId);
}

function isByStage<T>(value: unknown): value is { byStage: Record<string, T> } {
  return isRecord(value) && isRecord(value["byStage"]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// ---------- Value types ----------

type Check = (value: unknown, path: string, errors: string[]) => void;

function valueType(what: string, test: (value: unknown) => boolean): Check {
  return (value, path, errors) => {
    if (!test(value)) errors.push(`${path}: expected ${what}`);
  };
}

const text = valueType("text", (value) => typeof value === "string");
const number = valueType("a number", (value) => typeof value === "number" && Number.isFinite(value));
const index = valueType("a whole number from 0", (value) => Number.isInteger(value) && (value as number) >= 0);
const flag = valueType("true or false", (value) => typeof value === "boolean");
const color = valueType("a colour #rrggbb", (value) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value));
const month = valueType("a month from 1 to 12", (value) => Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 12);

function list(item: Check): Check {
  return (value, path, errors) => {
    if (!Array.isArray(value)) errors.push(`${path}: expected a list`);
    else value.forEach((entry, i) => item(entry, `${path}[${i}]`, errors));
  };
}

function tuple(...items: Check[]): Check {
  return (value, path, errors) => {
    if (!Array.isArray(value) || value.length !== items.length) {
      errors.push(`${path}: expected a list of ${items.length} values`);
    } else items.forEach((item, i) => item(value[i], `${path}[${i}]`, errors));
  };
}

function record(item: Check): Check {
  return (value, path, errors) => {
    if (!isRecord(value)) errors.push(`${path}: expected an object`);
    else for (const [key, entry] of Object.entries(value)) item(entry, join(path, key), errors);
  };
}

/** Fields with a name that ends in "!" are required. Unknown fields are ignored. */
function object(fields: Record<string, Check>): Check {
  return (value, path, errors) => {
    if (!isRecord(value)) {
      errors.push(`${path}: expected an object`);
      return;
    }
    for (const [name, check] of Object.entries(fields)) {
      const required = name.endsWith("!");
      const key = required ? name.slice(0, -1) : name;
      if (value[key] !== undefined) check(value[key], join(path, key), errors);
      else if (required) errors.push(`${join(path, key)}: missing`);
    }
  };
}

function byStage(item: Check): Check {
  return (value, path, errors) => {
    if (isRecord(value) && "byStage" in value) record(item)(value["byStage"], `${path}.byStage`, errors);
    else item(value, path, errors);
  };
}

function join(path: string, key: string): string {
  return path === "" ? key : `${path}.${key}`;
}

const point = tuple(number, number);
const points = list(point);
const stageIds = list(text);
const months = tuple(month, month);
const planting = record(number);

const plant = object({
  form: text,
  height: number,
  width: number,
  leafColor: color,
  flowerColor: color,
  flowerMonths: months,
  evergreen: flag,
  autumnColor: color,
  springColor: color,
  fruitColor: color,
  fruitMonths: months,
});

const gardenDataSchema = object({
  stages: list(object({ "id!": text, "label!": text })),
  defaultStage: text,
  site: object({ boundary: points, streetEdge: index, surroundings: flag }),
  terrain: object({
    zeroAltitude: number,
    houseAltitude: number,
    edgeAltitudes: list(tuple(number, number, number)),
    hollows: list(
      object({ "line!": points, "width!": number, "depth!": number, stages: stageIds, name: text, info: text }),
    ),
  }),
  house: object({
    roofs: list(object({ "walls!": list(text), "height!": number })),
    facades: list(object({ "walls!": list(text), "color!": color })),
    canopies: list(object({ "outline!": points, "bottom!": number, "top!": number })),
    solarPanels: list(object({ "outline!": points, "moduleCount!": index })),
    chimneys: list(object({ "x!": number, "y!": number })),
  }),
  plants: record(plant),
  objects: record(
    object({
      type: byStage(text),
      stages: stageIds,
      info: byStage(text),
      surface: byStage(text),
      planting: byStage(planting),
      underplanting: byStage(planting),
      density: number,
      species: text,
      scale: byStage(number),
      width: byStage(number),
      depth: byStage(number),
    }),
  ),
  fences: list(
    object({
      "type!": text,
      "height!": number,
      "lines!": list(points),
      gates: list(object({ "from!": point, "to!": point })),
      stages: stageIds,
      name: text,
      info: text,
    }),
  ),
  lights: list(object({ "type!": text, "x!": number, "y!": number, stages: stageIds })),
  viewpoints: list(object({ "name!": text, "x!": number, "y!": number, "lookAt!": point, height: number })),
});

// ---------- References ----------

function warningsFor(data: GardenData, plan: PlanIndex): string[] {
  const warnings: string[] = [];
  const stageSet = new Set((data.stages ?? []).map((stage) => stage.id));
  const plants = new Set([...Object.keys(STANDARD_PLANTS), ...Object.keys(data.plants ?? {})]);

  const known = (path: string, what: string, value: string, values: readonly string[]): void => {
    if (!values.includes(value)) warnings.push(`${path}: unknown ${what} "${value}"`);
  };
  const stage = (path: string, id: string): void => {
    if (!stageSet.has(id)) warnings.push(`${path}: unknown stage "${id}"`);
  };
  const stagesOf = (path: string, element: StagedElement): void => {
    for (const id of element.stages ?? []) stage(`${path}.stages`, id);
  };
  /** All values of a field. It also checks their stage IDs. */
  const stageValues = <T>(path: string, value: ByStage<T> | undefined): T[] => {
    if (value === undefined) return [];
    if (!isByStage<T>(value)) return [value];
    Object.keys(value.byStage).forEach((id) => stage(path, id));
    return Object.values(value.byStage);
  };

  if (data.defaultStage !== undefined) stage("defaultStage", data.defaultStage);

  for (const [name, entry] of Object.entries(data.plants ?? {})) {
    const complete = entry.form && entry.height && entry.width && entry.leafColor;
    if (!(name in STANDARD_PLANTS) && !complete) {
      warnings.push(`plants.${name}: a new plant needs form, height, width and leafColor`);
    }
    if (entry.form !== undefined) known(`plants.${name}.form`, "type", entry.form, PLANT_FORMS);
  }

  for (const [id, entry] of Object.entries(data.objects ?? {})) {
    const path = `objects.${id}`;
    const kind = plan.get(id);
    if (kind === undefined) warnings.push(`${path}: the object is not in the plan`);
    stagesOf(path, entry);
    for (const type of stageValues(`${path}.type`, entry.type)) {
      const isRoomType = (ROOM_TYPES as readonly string[]).includes(type);
      const isFurnitureType = (FURNITURE_TYPES as readonly string[]).includes(type);
      if (!isRoomType && !isFurnitureType) {
        warnings.push(`${path}.type: unknown type "${type}"`);
      } else if (kind !== undefined && kind !== (isRoomType ? "room" : "furniture")) {
        warnings.push(`${path}.type: "${type}" does not fit a ${kind}`);
      }
    }
    for (const surface of stageValues(`${path}.surface`, entry.surface)) {
      known(`${path}.surface`, "surface", surface, SURFACES);
    }
    for (const field of ["planting", "underplanting"] as const) {
      for (const mix of stageValues<Record<string, number>>(`${path}.${field}`, entry[field])) {
        for (const name of Object.keys(mix)) known(`${path}.${field}`, "plant", name, [...plants]);
      }
    }
    if (entry.species !== undefined) known(`${path}.species`, "plant", entry.species, [...plants]);
    stageValues(`${path}.info`, entry.info);
    stageValues(`${path}.scale`, entry.scale);
    stageValues(`${path}.width`, entry.width);
    stageValues(`${path}.depth`, entry.depth);
  }

  for (const field of ["roofs", "facades"] as const) {
    (data.house?.[field] ?? []).forEach((entry, i) => {
      for (const id of entry.walls) {
        const kind = plan.get(id);
        const path = `house.${field}[${i}].walls`;
        if (kind === undefined) warnings.push(`${path}: the object "${id}" is not in the plan`);
        else if (kind !== "wall") warnings.push(`${path}: the object "${id}" is not a wall`);
      }
    });
  }

  (data.terrain?.hollows ?? []).forEach((hollow, i) => stagesOf(`terrain.hollows[${i}]`, hollow));
  (data.fences ?? []).forEach((fence, i) => {
    known(`fences[${i}].type`, "type", fence.type, FENCE_TYPES);
    stagesOf(`fences[${i}]`, fence);
  });
  (data.lights ?? []).forEach((light, i) => {
    known(`lights[${i}].type`, "type", light.type, LIGHT_TYPES);
    stagesOf(`lights[${i}]`, light);
  });

  return warnings;
}
