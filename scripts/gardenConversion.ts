/**
 * Converts the old garten.json into garden data version 1 and adds the missing
 * objects to the plan. See docs/garden-view.md, "From garten.json to garden
 * data". This is a one-time conversion, not part of the app.
 */
import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import JSZip from "jszip";
import {
  parseGardenData,
  type ByStage,
  type GardenData,
  type ObjectEntry,
  type Plant,
  type Point,
} from "../src/garden/gardenData.ts";
import { STANDARD_PLANTS } from "../src/garden/standardPlants.ts";
import { iconFor, modelFor } from "./gardenModels.ts";
import type { OldArea, OldBed, OldGarden, OldObject, OldPlant, OldStaged } from "./oldGarden.ts";
import {
  element,
  escapeXml,
  insertAfterRoom,
  insertBefore,
  parseXml,
  readPlan,
  setAttributes,
  type Plan,
  type PlanPiece,
  type PlanRoom,
} from "./planXml.ts";

export type Status = "linked" | "added" | "moved" | "dropped";

export interface ReportEntry {
  source: string;
  status: Status;
  detail: string;
}

export interface Conversion {
  plan: Buffer;
  data: GardenData;
  entries: ReportEntry[];
  /** Things that a person must look at. */
  notes: string[];
  /** Plan objects without a garten.json entry. They stay as they are. */
  untouched: string[];
  report: string;
}

const STAGES: Record<string, string> = { einzug: "moveIn", ziel: "target" };
const STAGE_LABELS = [
  { id: "moveIn", label: "Zum Einzug" },
  { id: "target", label: "Zielbild" },
];

const SURFACE_NAMES: Record<string, string> = {
  kies: "gravel",
  schotter: "crushedStone",
  pflaster: "paving",
  platten: "slabs",
  terrassenplatten: "terraceTiles",
  beton: "concrete",
};
const SURFACE_COLORS: Record<string, string> = {
  gravel: "00C8C4BA",
  crushedStone: "00BDB6A8",
  paving: "00B3A796",
  slabs: "00C4BFB5",
  terraceTiles: "00BBAA98",
  concrete: "00B8B8B4",
};

const OBJECT_TYPES: Record<string, string> = {
  baum: "plant",
  huette: "shed",
  hochbeet: "raisedBed",
  sandkiste: "sandbox",
  trampolin: "trampoline",
  waeschespinne: "clothesDryer",
  roboterstation: "mowerStation",
  waermepumpe: "heatPump",
  deckel: "cover",
  esstisch: "diningTable",
  lounge: "lounge",
  auto: "car",
};
const OLD_PLANT_FORMS: Record<string, string> = {
  polster: "cushion",
  gras: "grass",
  aehre: "spike",
  dolde: "umbel",
  blatt: "foliage",
  farn: "fern",
  strauch: "shrub",
  baum: "tree",
};
const OLD_LIGHT_TYPES: Record<string, string> = { spot: "spot", wand: "wall", poller: "bollard", strahler: "uplight" };
const OLD_FENCE_TYPES: Record<string, string> = { maschendraht: "chainLink" };

/** Names of plan objects for old IDs. Without a rule, the old name must be equal. */
const ROOM_NAMES: Record<string, RegExp> = {
  "sonnenbeet-1": /s(ü|ue)d-?west 1|sonnenbeet.*1/i,
  "sonnenbeet-2": /s(ü|ue)d-?west 2|sonnenbeet.*2/i,
};
const PIECE_NAMES: Record<string, RegExp> = {
  marille: /marill|aprikos|apricot/i,
  ahorn: /ahorn|maple/i,
  felsenbirne: /felsenbirne/i,
  sandkiste: /trampolin|sandkiste|sandbox/i,
  trampolin: /trampolin|sandkiste|sandbox/i,
  waeschespinne: /w(ä|ae)schespinne|clothes ?dry|laundry/i,
  huette: /gartenh(ü|ue)tte|ger(ä|ae)tehaus|garden.?hut|shed/i,
  hochbeet: /hochbeet|raised.*bed/i,
  roboterstation: /roboter|mower/i,
  waermepumpe: /w(ä|ae)rmepumpe|heat ?pump/i,
  zisterne: /zisternendeckel|cistern (lid|cover)/i,
  sickerschacht: /sickerschacht/i,
  esstisch: /^esstisch/i,
  lounge: /lounge/i,
  auto: /^(auto|pkw)\b/i,
};
/** One plan object can stand for these entries, one in each stage. */
const SHARED_PIECES = [["sandkiste", "trampolin"]];
const LAWN_NAME = /rasen|lawn/i;

/** Distance in cm from which a moved object is worth a look. */
const MOVED = 50;

export async function convertPlan(
  planZip: Buffer,
  gardenText: string,
  createId: (tag: string) => string = (tag) => `${tag}-${randomUUID()}`,
): Promise<Conversion> {
  const zip = new JSZip(planZip);
  const homeXml = zip.file("Home.xml")?.asNodeBuffer().toString("utf8");
  if (homeXml === undefined) throw new Error("The plan has no Home.xml entry");
  const old = JSON.parse(gardenText) as OldGarden;
  const plan = readPlan(homeXml);
  if (plan.propertyNames.includes("webhome3d.gardenData")) {
    throw new Error("The plan already has garden data");
  }

  const converter = new Converter(old, plan, createId);
  converter.run();
  const { data, entries, notes } = converter;

  // New content entries. SweetHome3D names them with numbers.
  const names = Object.keys(zip.files).map((name) => Number(name.split("/")[0]));
  let next = Math.max(-1, ...names.filter(Number.isInteger)) + 1;
  let digests = "";
  const addContent = (bytes: Buffer): string => {
    const name = String(next++);
    zip.file(name, bytes, { binary: true });
    digests += `Name: ${name}\nSHA-1-Digest: ${createHash("sha1").update(bytes).digest("base64")}\n\n`;
    return name;
  };
  const pieces = converter.newPieces.map(({ model, ...attributes }) => {
    const bytes = Buffer.from(model.obj);
    return element("pieceOfFurniture", {
      ...attributes,
      model: addContent(bytes),
      icon: addContent(iconFor(model.color)),
      color: model.color,
      modelSize: bytes.length,
    });
  });

  let xml = homeXml;
  xml = insertBefore(xml, ["wall", "room", "polyline", "dimensionLine", "label"], pieces);
  const rooms = converter.newRooms.map(
    ({ points, ...attributes }) =>
      [
        element("room", attributes).replace("/>", ">"),
        ...points.map(([x, y]) => `  ${element("point", { x, y })}`),
        "</room>",
      ].join("\n  "),
  );
  if (rooms.length > 0) {
    // Later rooms cover earlier rooms. So the new floors go directly after the
    // ground, and the beds and paths of the plan stay on top.
    const lawn = groundRoom(plan);
    xml = lawn ? insertAfterRoom(xml, lawn.id, rooms) : insertBefore(xml, ["polyline", "dimensionLine", "label"], rooms);
  }
  xml = insertBefore(
    xml,
    ["furnitureVisibleProperty", "environment", "backgroundImage", "print", "compass"],
    [`<property name='webhome3d.gardenData' value='${escapeXml(JSON.stringify(data))}'/>`],
  );
  if (converter.location) {
    xml = setAttributes(xml, "compass", {
      latitude: String(converter.location.latitude),
      longitude: String(converter.location.longitude),
    });
  }

  verify(homeXml, xml, data);

  zip.file("Home.xml", Buffer.from(xml, "utf8"), { binary: true });
  // The old serialized entry is stale. SweetHome3D would read it first.
  zip.remove("Home");
  const oldDigests = zip.file("ContentDigests")?.asText();
  if (oldDigests !== undefined && digests !== "") {
    zip.file("ContentDigests", oldDigests.replace(/\n*$/, "\n\n") + digests);
  }

  const untouched = converter.untouched();
  return {
    plan: zip.generate({ type: "nodebuffer", compression: "DEFLATE" }),
    data,
    entries,
    notes,
    untouched,
    report: formatReport(entries, notes, untouched),
  };
}

/** The new floors go after this room, and new objects use its level. */
function groundRoom(plan: Plan): PlanRoom | undefined {
  return plan.rooms.find((room) => LAWN_NAME.test(room.name)) ?? plan.rooms.at(-1);
}

/** Each element of the old plan must still be there, unchanged. */
function verify(oldXml: string, newXml: string, data: GardenData): void {
  const byId = (xml: string): Map<string, string> =>
    new Map(
      [...parseXml(xml).querySelectorAll("[id]")].map((node) => [node.getAttribute("id")!, node.outerHTML]),
    );
  const after = byId(newXml);
  for (const [id, markup] of byId(oldXml)) {
    if (after.get(id) !== markup) throw new Error(`Conversion changed the object ${id}`);
  }
  const result = parseGardenData(JSON.stringify(data), readPlan(newXml).index);
  const problems = result.ok ? result.warnings : result.errors;
  if (problems.length > 0) throw new Error(`Invalid garden data:\n${problems.join("\n")}`);
}

interface NewPiece {
  id: string;
  level: string | null;
  name: string;
  x: number;
  y: number;
  angle: number;
  width: number;
  depth: number;
  height: number;
  nameVisible: string;
  model: ReturnType<typeof modelFor>;
}

interface NewRoom {
  id: string;
  level: string | null;
  name: string;
  areaVisible: string;
  floorColor: string;
  ceilingVisible: string;
  ceilingFlat: string;
  points: Point[];
}

class Converter {
  readonly data: GardenData = { version: 1 };
  readonly entries: ReportEntry[] = [];
  readonly notes: string[] = [];
  readonly newPieces: NewPiece[] = [];
  readonly newRooms: NewRoom[] = [];
  location: { latitude: number; longitude: number } | null = null;
  private readonly linked = new Set<string>();
  private readonly old: OldGarden;
  private readonly plan: Plan;
  private readonly createId: (tag: string) => string;

  constructor(old: OldGarden, plan: Plan, createId: (tag: string) => string) {
    this.old = old;
    this.plan = plan;
    this.createId = createId;
  }

  run(): void {
    this.data.stages = STAGE_LABELS;
    this.data.defaultStage = "target";
    this.header();
    this.site();
    this.house();
    this.plants();
    this.areas();
    this.beds();
    this.objects();
    this.fencesLightsViewpoints();
    if (this.newRooms.length > 0) {
      this.notes.push(
        "New rooms lie over older ground rooms. SweetHome3D shows the later room and cuts the earlier one, so they do not overlap. The old rooms are not changed.",
      );
      if (!this.plan.rooms.some((room) => LAWN_NAME.test(room.name))) {
        this.notes.push(
          "The plan has no lawn room. The new rooms are last, so they can cover beds and paths. Check this.",
        );
      }
    }
  }

  private report(source: string, status: Status, detail: string): void {
    this.entries.push({ source, status, detail });
  }

  /** Reports each field that the conversion does not know. */
  private checkFields(source: string, entry: object, fields: string): void {
    for (const key of Object.keys(entry)) {
      if (key === "_hinweis") {
        this.report(`${source}._hinweis`, "dropped", "comment about the old file");
      } else if (!fields.split(" ").includes(key)) {
        this.report(`${source}.${key}`, "dropped", "unknown field, the conversion has no place for it");
        this.notes.push(`${source}.${key} is an unknown field. It is not in the new plan.`);
      }
    }
  }

  private header(): void {
    this.checkFields(
      "garten.json",
      this.old,
      "titel stand norden breite laenge grundstueck gelaende haus pflanzen flaechen beete objekte zaeune leuchten blickpunkte",
    );
    if (this.old.titel !== undefined) this.report("titel", "dropped", `"${this.old.titel}": the plan has its own name`);
    if (this.old.stand !== undefined) this.report("stand", "dropped", `"${this.old.stand}": date of the old file`);

    const compass = this.plan.compass;
    const { norden, breite, laenge } = this.old;
    if (norden !== undefined) {
      this.report("norden", "dropped", "the compass of the plan has the north direction");
      const planNorth = ((compass?.northDirection ?? 0) * 180) / Math.PI;
      if (!compass || angleBetween(planNorth, norden) > 0.5) {
        this.notes.push(`North differs: compass ${planNorth.toFixed(1)}, garten.json ${norden}. The compass stays.`);
      }
    }
    if (breite !== undefined && laenge !== undefined) {
      if (!compass) throw new Error("The plan has no compass");
      this.location = { latitude: (breite * Math.PI) / 180, longitude: (laenge * Math.PI) / 180 };
      this.report("breite", "moved", "latitude of the plan compass (radians)");
      this.report("laenge", "moved", "longitude of the plan compass (radians)");
    }
  }

  private site(): void {
    const { grundstueck, gelaende } = this.old;
    if (grundstueck) {
      // The old viewer draws the street along the side before the last corner.
      this.data.site = { boundary: grundstueck, streetEdge: grundstueck.length - 2, surroundings: true };
      this.report("grundstueck", "moved", "site.boundary, site.streetEdge and site.surroundings");
    }
    if (gelaende) {
      this.checkFields("gelaende", gelaende, "null amHaus rand");
      const terrain = (this.data.terrain ??= {});
      if (gelaende.null !== undefined) terrain.zeroAltitude = gelaende.null;
      if (gelaende.amHaus !== undefined) terrain.houseAltitude = gelaende.amHaus;
      if (gelaende.rand) terrain.edgeAltitudes = gelaende.rand;
      this.report("gelaende", "moved", "terrain.zeroAltitude, houseAltitude and edgeAltitudes");
    }
  }

  private house(): void {
    const house = this.old.haus;
    if (!house) return;
    this.checkFields("haus", house, "baukoerper vordaecher oeffnungen innenwaende photovoltaik kamin");
    const result = (this.data.house = {} as NonNullable<GardenData["house"]>);
    const withFacade = new Set<string>();
    for (const body of house.baukoerper ?? []) {
      this.checkFields(`haus.baukoerper/${body.id}`, body, "id form oben farbe");
      const walls = this.plan.walls
        .filter((wall) => wall.height > 100 && isAlong(wall.start, wall.end, body.form))
        .map((wall) => wall.id);
      if (walls.length === 0) this.notes.push(`No wall of the plan follows the building part "${body.id}".`);
      (result.roofs ??= []).push({ walls, height: centimetres(body.oben) });
      // A wall between two parts gets the colour of the first part.
      const facade = walls.filter((id) => !withFacade.has(id));
      facade.forEach((id) => withFacade.add(id));
      (result.facades ??= []).push({ walls: facade, color: body.farbe });
      this.report(
        `haus.baukoerper/${body.id}`,
        "moved",
        `house.roofs and house.facades with ${walls.length} walls of the plan. The outline is dropped: the walls hold it`,
      );
    }
    for (const canopy of house.vordaecher ?? []) {
      this.checkFields(`haus.vordaecher/${canopy.id}`, canopy, "id form unten oben");
      (result.canopies ??= []).push({
        outline: canopy.form,
        bottom: centimetres(canopy.unten),
        top: centimetres(canopy.oben),
      });
      this.report(`haus.vordaecher/${canopy.id}`, "moved", "house.canopies (the ID is dropped)");
    }
    if (house.photovoltaik) {
      this.checkFields("haus.photovoltaik", house.photovoltaik, "form module");
      result.solarPanels = [{ outline: house.photovoltaik.form, moduleCount: house.photovoltaik.module }];
      this.report("haus.photovoltaik", "moved", "house.solarPanels");
    }
    if (house.kamin) {
      result.chimneys = [{ x: house.kamin[0], y: house.kamin[1] }];
      this.report("haus.kamin", "moved", "house.chimneys");
    }
    for (const key of ["oeffnungen", "innenwaende"] as const) {
      const list = house[key];
      if (list) this.report(`haus.${key}`, "dropped", `${list.length} entries: the plan has them`);
    }
  }

  private plants(): void {
    for (const [name, value] of Object.entries(this.old.pflanzen ?? {})) {
      if (typeof value === "string") {
        this.report(`pflanzen.${name}`, "dropped", "comment about the plant fields");
        continue;
      }
      const plant = toPlant(value);
      this.checkFields(
        `pflanzen/${name}`,
        value,
        "form hoehe breite laub bluete blueht wintergruen herbst austrieb frucht fruchtmonate",
      );
      if (isDeepStrictEqual(plant, STANDARD_PLANTS[name])) {
        this.report(`pflanzen/${name}`, "dropped", "standard plant of the app with the same values");
      } else {
        (this.data.plants ??= {})[name] = plant;
        this.report(`pflanzen/${name}`, "moved", "plants");
      }
    }
  }

  private areas(): void {
    for (const area of this.old.flaechen ?? []) {
      const source = `flaechen/${area.id}`;
      this.checkFields(source, area, "id name art stufen form info linie breite tiefe");
      if (area.art === "mulde") this.hollow(source, area);
      else this.surface(source, area);
    }
  }

  private dropFields(source: string, entry: object, fields: string[], reason: string): void {
    for (const field of fields) {
      if (field in entry) this.report(`${source}.${field}`, "dropped", reason);
    }
  }

  private hollow(source: string, area: OldArea): void {
    const { linie, breite, tiefe } = area;
    if (!linie || breite === undefined || tiefe === undefined) {
      throw new Error(`${source}: a hollow needs linie, breite and tiefe`);
    }
    this.dropFields(source, area, ["form"], "a hollow is a line with a width and a depth");
    const terrain = (this.data.terrain ??= {});
    const stages = toStages(area.stufen);
    const info = area.info === undefined ? {} : { info: plain(area.info, `${source}.info`) };
    (terrain.hollows ??= []).push({
      line: linie,
      width: breite,
      depth: centimetres(tiefe),
      ...(area.name === undefined ? {} : { name: area.name }),
      ...info,
      ...stages,
    });
    const room = this.findRoom(area.id, area.name, linie);
    if (room) {
      (this.data.objects ??= {})[room.id] = stages;
      this.linked.add(room.id);
    }
    this.report(
      source,
      "moved",
      `terrain.hollows${room ? `. The room "${room.name}" gets the same stages` : ""}`,
    );
  }

  private surface(source: string, area: OldArea): void {
    if (area.art === undefined || !area.form) {
      this.report(source, "dropped", "no surface or no outline");
      this.notes.push(`${source} has no surface or no outline.`);
      return;
    }
    this.dropFields(source, area, ["linie", "breite", "tiefe"], "only a hollow uses this field");
    const surface = toStaged(area.art, (value) => {
      const name = SURFACE_NAMES[value];
      if (!name) throw new Error(`${source}: unknown surface "${value}"`);
      return name;
    });
    const entry: ObjectEntry = {
      type: "surface",
      surface,
      ...toStages(area.stufen),
      ...(area.info === undefined ? {} : { info: toStaged(area.info) }),
    };
    this.linkRoom(source, area, area.form, entry, lastValue(surface));
  }

  private beds(): void {
    for (const bed of this.old.beete ?? []) {
      const source = `beete/${bed.id}`;
      this.checkFields(source, bed, "id name stufen form dichte pflanzen unterpflanzung info");
      if (!bed.form?.length) throw new Error(`${source}: a bed needs an outline`);
      const entry: ObjectEntry = {
        type: "bed",
        ...toStages(bed.stufen),
        ...(bed.pflanzen === undefined ? {} : { planting: toStaged(bed.pflanzen) }),
        ...(bed.unterpflanzung === undefined ? {} : { underplanting: toStaged(bed.unterpflanzung) }),
        ...(bed.dichte === undefined ? {} : { density: bed.dichte }),
        ...(bed.info === undefined ? {} : { info: toStaged(bed.info) }),
      };
      this.linkRoom(source, bed, bed.form, entry, null);
    }
  }

  private findRoom(oldId: string, name: string | undefined, outline: Point[]): PlanRoom | undefined {
    const rule = ROOM_NAMES[oldId];
    const found = this.plan.rooms.filter(
      (room) =>
        !this.linked.has(room.id) &&
        (rule ? rule.test(room.name) : name !== undefined && room.name.toLowerCase() === name.toLowerCase()),
    );
    const at = centroid(outline);
    found.sort((a, b) => distance(centroid(a.points), at) - distance(centroid(b.points), at));
    if (found.length > 1) this.notes.push(`${oldId}: ${found.length} rooms match. The nearest is linked.`);
    return found[0];
  }

  private linkRoom(
    source: string,
    old: OldArea | OldBed,
    outline: Point[],
    entry: ObjectEntry,
    surface: string | null,
  ): void {
    const objects = (this.data.objects ??= {});
    const room = this.findRoom(old.id, old.name, outline);
    if (room) {
      this.linked.add(room.id);
      objects[room.id] = entry;
      this.report(source, "linked", `room "${room.name}" (${room.id}). The plan holds the outline`);
      const before = area(outline);
      const now = area(room.points);
      if (Math.abs(before - now) > before * 0.03 || distance(centroid(outline), centroid(room.points)) > 10) {
        this.notes.push(
          `${source}: the outline of the plan differs (${squareMetres(now)}, garten.json ${squareMetres(before)}). The plan wins.`,
        );
      }
      return;
    }
    const id = this.createId("room");
    this.newRooms.push({
      id,
      level: this.newLevel(),
      name: old.name ?? old.id,
      areaVisible: "false",
      floorColor: SURFACE_COLORS[surface ?? ""] ?? "009C8A66",
      ceilingVisible: "false",
      ceilingFlat: "true",
      points: outline,
    });
    this.linked.add(id);
    objects[id] = entry;
    this.report(source, "added", `new room "${old.name ?? old.id}" (${id}) with the old outline`);
  }

  private newLevel(): string | null {
    return groundRoom(this.plan)?.level ?? this.plan.levels[0] ?? null;
  }

  private objects(): void {
    const objects = this.old.objekte ?? [];
    const done = new Set<string>();
    for (const object of objects) {
      if (done.has(object.id)) continue;
      const partners = SHARED_PIECES.find((ids) => ids.includes(object.id)) ?? [object.id];
      const group = objects.filter((other) => partners.includes(other.id));
      group.forEach((other) => done.add(other.id));
      const piece = this.findPiece(object);
      if (piece) this.linkPiece(piece, group);
      else group.forEach((other) => this.addPiece(other));
    }
  }

  private findPiece(object: OldObject): PlanPiece | undefined {
    const rule = PIECE_NAMES[object.id];
    const found = this.plan.pieces.filter(
      (piece) =>
        piece.tag !== "doorOrWindow" &&
        piece.visible &&
        !this.linked.has(piece.id) &&
        (rule ? rule.test(piece.name) : piece.name.toLowerCase() === object.name?.toLowerCase()),
    );
    const at: Point = [object.x, object.y];
    found.sort((a, b) => distance([a.x, a.y], at) - distance([b.x, b.y], at));
    if (found.length > 1) this.notes.push(`objekte/${object.id}: ${found.length} objects match. The nearest is linked.`);
    return found[0];
  }

  private entryFor(object: OldObject): ObjectEntry {
    const source = `objekte/${object.id}`;
    this.checkFields(source, object, "id name typ art x y winkel breite tiefe durchmesser hoehe groesse stufen info");
    const type = OBJECT_TYPES[object.typ];
    if (!type) throw new Error(`${source}: unknown type "${object.typ}"`);
    return {
      type,
      ...toStages(object.stufen),
      ...(object.art === undefined ? {} : { species: object.art }),
      ...(object.groesse === undefined ? {} : { scale: toStaged(object.groesse) }),
      ...(object.info === undefined ? {} : { info: toStaged(object.info) }),
    };
  }

  private linkPiece(piece: PlanPiece, group: OldObject[]): void {
    this.linked.add(piece.id);
    const found = group.map((object) => ({ object, entry: this.entryFor(object) }));
    const entry = found.length === 1 ? found[0]!.entry : mergeByStage(found.map((item) => item.entry));
    for (const { object, entry: own } of found) {
      const source = `objekte/${object.id}`;
      const comparison = this.compare(object, piece);
      const keepSize = found.length > 1 && comparison.size !== null;
      // The plan has one size. Keep the size of an entry that shares the object.
      if (keepSize) {
        for (const stage of own.stages ?? []) {
          for (const [field, value] of Object.entries(comparison.size!) as ["width" | "depth", number][]) {
            const sizes = (entry[field] ??= { byStage: {} }) as { byStage: Record<string, number> };
            sizes.byStage[stage] = value;
          }
        }
      }
      this.report(
        source,
        "linked",
        `"${piece.name}" (${piece.id}). The plan holds position, rotation and size` +
          (object.name && object.name !== piece.name ? `. The old name "${object.name}" is dropped` : "") +
          (keepSize ? ". The old size is kept as width and depth for its stage" : ""),
      );
      const lost = comparison.differences.filter((item) => !(keepSize && item.startsWith("size ")));
      if (lost.length > 0) this.notes.push(`${source}: the plan differs (${lost.join(", ")}). The plan wins.`);
    }
    (this.data.objects ??= {})[piece.id] = entry;
  }

  private compare(
    object: OldObject,
    piece: PlanPiece,
  ): { differences: string[]; size: { width: number; depth: number } | null } {
    const differences: string[] = [];
    const moved = distance([object.x, object.y], [piece.x, piece.y]);
    if (moved > MOVED) differences.push(`moved ${(moved / 100).toFixed(2)} m`);
    if (object.winkel !== undefined) {
      const turn = angleBetween((piece.angle * 180) / Math.PI, object.winkel);
      if (turn > 2) differences.push(`turned ${Math.round(turn)} degrees`);
    }
    const width = object.breite ?? object.durchmesser;
    const depth = object.tiefe ?? object.durchmesser;
    let size = null;
    if (width !== undefined && depth !== undefined && (Math.abs(width - piece.width) > 5 || Math.abs(depth - piece.depth) > 5)) {
      differences.push(`size ${piece.width} x ${piece.depth}, garten.json ${width} x ${depth}`);
      size = { width, depth };
    }
    if (object.hoehe !== undefined && Math.abs(centimetres(object.hoehe) - piece.height) > 5) {
      differences.push(`height ${piece.height}, garten.json ${centimetres(object.hoehe)}`);
    }
    return { differences, size };
  }

  private addPiece(object: OldObject): void {
    const source = `objekte/${object.id}`;
    const entry = this.entryFor(object);
    const height = object.hoehe === undefined ? undefined : centimetres(object.hoehe);
    const model = modelFor(entry.type as string, object.breite ?? object.durchmesser, object.tiefe ?? object.durchmesser, height);
    const degrees = object.winkel ?? 0;
    const angle = (((degrees % 360) + 360) % 360) * (Math.PI / 180);
    const id = this.createId("pieceOfFurniture");
    this.newPieces.push({
      id,
      level: this.newLevel(),
      name: object.name ?? object.id,
      x: Math.round(object.x - model.offsetY * Math.sin(angle)),
      y: Math.round(object.y + model.offsetY * Math.cos(angle)),
      angle,
      width: model.width,
      depth: model.depth,
      height: model.height,
      nameVisible: "false",
      model,
    });
    (this.data.objects ??= {})[id] = entry;
    this.linked.add(id);
    this.report(source, "added", `new object "${object.name ?? object.id}" (${id}) with a simple model`);
    if (model.placeholder) {
      this.notes.push(`${source} was not in the plan. It is a plain box now.`);
    } else {
      this.dropFields(source, object, ["breite", "tiefe", "durchmesser", "hoehe"], "the new model has its own size");
    }
  }

  private fencesLightsViewpoints(): void {
    this.old.zaeune?.forEach((fence, i) => {
      const source = `zaeune/${fence.id ?? i}`;
      this.checkFields(source, fence, "id name art hoehe stufen linien tore info");
      const type = OLD_FENCE_TYPES[fence.art];
      if (!type) throw new Error(`${source}: unknown fence "${fence.art}"`);
      (this.data.fences ??= []).push({
        type,
        height: centimetres(fence.hoehe),
        lines: fence.linien,
        ...(fence.tore ? { gates: fence.tore.map((gate) => ({ from: gate.von, to: gate.bis })) } : {}),
        ...(fence.name === undefined ? {} : { name: fence.name }),
        ...(fence.info === undefined ? {} : { info: fence.info }),
        ...toStages(fence.stufen),
      });
      fence.tore?.forEach((gate, at) => this.checkFields(`${source}.tore/${at}`, gate, "von bis"));
      this.report(source, "moved", "fences");
    });
    this.old.leuchten?.forEach((light, i) => {
      const source = `leuchten/${i}`;
      this.checkFields(source, light, "typ x y stufen");
      const type = OLD_LIGHT_TYPES[light.typ];
      if (!type) throw new Error(`${source}: unknown light "${light.typ}"`);
      (this.data.lights ??= []).push({ type, x: light.x, y: light.y, ...toStages(light.stufen) });
      this.report(source, "moved", `lights (${type})`);
    });
    this.old.blickpunkte?.forEach((view, i) => {
      const source = `blickpunkte/${i}`;
      this.checkFields(source, view, "name x y blick hoehe");
      (this.data.viewpoints ??= []).push({
        name: view.name,
        x: view.x,
        y: view.y,
        lookAt: view.blick,
        ...(view.hoehe === undefined ? {} : { height: centimetres(view.hoehe) }),
      });
      this.report(source, "moved", `viewpoints "${view.name}"`);
    });
  }

  /** Rooms, and objects outside the building, that no old entry names. */
  untouched(): string[] {
    const bodies = this.old.haus?.baukoerper ?? [];
    const outside = (at: Point): boolean => !bodies.some((body) => isInside(body.form, at));
    const rooms = this.plan.rooms
      .filter((room) => !this.linked.has(room.id) && (room.name !== "" || room.points.some(outside)))
      .map((room) => `room "${room.name || "(no name)"}" (${room.id})`);
    const pieces = this.plan.pieces
      .filter((piece) => piece.topLevel && piece.tag !== "doorOrWindow" && !this.linked.has(piece.id))
      .filter((piece) => outside([piece.x, piece.y]))
      .map((piece) => `object "${piece.name}" (${piece.id})`);
    return [...rooms, ...pieces];
  }
}

function formatReport(entries: ReportEntry[], notes: string[], untouched: string[]): string {
  const count = (status: Status): number => entries.filter((entry) => entry.status === status).length;
  const titles: Record<Status, string> = {
    linked: "Linked to a plan object",
    added: "Added to the plan",
    moved: "Moved to garden data",
    dropped: "Dropped",
  };
  const lines = [
    "Conversion of garten.json",
    "",
    `${entries.length} entries: ` +
      (Object.keys(titles) as Status[]).map((status) => `${count(status)} ${status}`).join(", "),
  ];
  for (const status of Object.keys(titles) as Status[]) {
    lines.push("", `== ${titles[status]}`);
    for (const entry of entries.filter((e) => e.status === status)) {
      lines.push(`${entry.source}: ${entry.detail}`);
    }
  }
  lines.push("", "== Check these", ...notes);
  lines.push("", "== Plan objects without an entry (unchanged)", ...untouched);
  return lines.join("\n") + "\n";
}

function toStages(stages: string[] | undefined): { stages?: string[] } {
  if (!stages) return {};
  return {
    stages: stages.map((stage) => {
      const id = STAGES[stage];
      if (!id) throw new Error(`Unknown stage "${stage}"`);
      return id;
    }),
  };
}

function isOldStaged<T>(value: OldStaged<T>): value is { einzug?: T; ziel?: T } {
  return typeof value === "object" && value !== null && !Array.isArray(value) && ("einzug" in value || "ziel" in value);
}

function toStaged<T>(value: OldStaged<T>, convert: (value: T) => T = (same) => same): ByStage<T> {
  if (!isOldStaged(value)) return convert(value);
  return {
    byStage: Object.fromEntries(
      Object.entries(value).map(([stage, own]) => [STAGES[stage] ?? stage, convert(own as T)]),
    ),
  };
}

/** The value of the last stage, for the colour of a new room. */
function lastValue(value: ByStage<string>): string {
  return typeof value === "string" ? value : Object.values(value.byStage).at(-1)!;
}

function plain(value: OldStaged<string>, source: string): string {
  if (isOldStaged(value)) throw new Error(`${source}: a value by stage is not possible here`);
  return value;
}

/** One entry for a plan object that stands for one thing in each stage. */
function mergeByStage(entries: ObjectEntry[]): ObjectEntry {
  const merged: Record<string, unknown> = {
    stages: [...new Set(entries.flatMap((entry) => entry.stages ?? []))],
  };
  const fields = new Set(entries.flatMap((entry) => Object.keys(entry)));
  fields.delete("stages");
  for (const field of fields as Set<keyof ObjectEntry>) {
    if (field === "species" || field === "density") {
      const own = new Set(entries.map((entry) => entry[field]).filter((value) => value !== undefined));
      if (own.size > 1) throw new Error(`A shared object cannot have two values of ${field}`);
      merged[field] = [...own][0];
      continue;
    }
    const byStage: Record<string, unknown> = {};
    for (const entry of entries) {
      const value = entry[field];
      if (value === undefined) continue;
      if (!entry.stages) throw new Error("A shared object needs stages");
      for (const stage of entry.stages) {
        byStage[stage] = typeof value === "object" && "byStage" in value
          ? (value as { byStage: Record<string, unknown> }).byStage[stage]
          : value;
      }
    }
    merged[field] = { byStage };
  }
  return merged as ObjectEntry;
}

function toPlant(old: OldPlant): Plant {
  const form = OLD_PLANT_FORMS[old.form];
  if (!form) throw new Error(`Unknown plant form "${old.form}"`);
  const plant: Plant = { form, height: old.hoehe, width: old.breite, leafColor: old.laub };
  if (old.bluete !== undefined) plant.flowerColor = old.bluete;
  if (old.blueht !== undefined) plant.flowerMonths = old.blueht;
  if (old.wintergruen !== undefined) plant.evergreen = old.wintergruen;
  if (old.herbst !== undefined) plant.autumnColor = old.herbst;
  if (old.austrieb !== undefined) plant.springColor = old.austrieb;
  if (old.frucht !== undefined) plant.fruitColor = old.frucht;
  if (old.fruchtmonate !== undefined) plant.fruitMonths = old.fruchtmonate;
  return plant;
}

/** The smaller angle between two directions, in degrees. */
function angleBetween(a: number, b: number): number {
  return Math.abs((((a - b) % 360) + 540) % 360 - 180);
}

function centimetres(metres: number): number {
  return Math.round(metres * 1000) / 10;
}

function squareMetres(squareCentimetres: number): string {
  return `${(squareCentimetres / 10_000).toFixed(1)} m2`;
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/** The mean of the points. Enough to find the nearest candidate. */
function centroid(points: Point[]): Point {
  const sum = points.reduce<Point>((total, p) => [total[0] + p[0], total[1] + p[1]], [0, 0]);
  return [sum[0] / points.length, sum[1] / points.length];
}

function area(points: Point[]): number {
  return Math.abs(
    points.reduce((sum, p, i) => {
      const q = points[(i + 1) % points.length]!;
      return sum + p[0] * q[1] - q[0] * p[1];
    }, 0) / 2,
  );
}

function isInside(outline: Point[], [x, y]: Point): boolean {
  let inside = false;
  outline.forEach((a, i) => {
    const b = outline[(i + outline.length - 1) % outline.length]!;
    if (a[1] > y !== b[1] > y && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) inside = !inside;
  });
  return inside;
}

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return distance(p, [a[0] + t * dx, a[1] + t * dy]);
}

/** True if a wall runs along the outline. The outline is the outer face. */
function isAlong(start: Point, end: Point, outline: Point[]): boolean {
  const middle: Point = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
  return [start, middle, end].every((point) =>
    outline.some((a, i) => distanceToSegment(point, a, outline[(i + 1) % outline.length]!) <= 40),
  );
}
