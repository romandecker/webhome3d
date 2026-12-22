/**
 * Reads Home.xml and inserts into its text. The text of all existing elements
 * stays byte for byte the same.
 */
import { JSDOM } from "jsdom";
import type { PlanIndex, PlanObjectKind, Point } from "../src/garden/gardenData.ts";

export interface PlanRoom {
  id: string;
  name: string;
  level: string | null;
  points: Point[];
}

export interface PlanPiece {
  id: string;
  name: string;
  tag: string;
  topLevel: boolean;
  visible: boolean;
  x: number;
  y: number;
  angle: number;
  width: number;
  depth: number;
  height: number;
}

export interface PlanWall {
  id: string;
  start: Point;
  end: Point;
  height: number;
}

export interface Plan {
  rooms: PlanRoom[];
  pieces: PlanPiece[];
  walls: PlanWall[];
  index: PlanIndex;
  levels: string[];
  compass: { northDirection: number; latitude: number; longitude: number } | null;
  propertyNames: string[];
}

const PIECE_TAGS = ["pieceOfFurniture", "doorOrWindow", "furnitureGroup", "light", "shelfUnit"];

export function parseXml(xml: string): Element {
  const { DOMParser } = new JSDOM("").window;
  return new DOMParser().parseFromString(xml, "text/xml").documentElement;
}

export function readPlan(xml: string): Plan {
  const home = parseXml(xml);
  const number = (element: Element, name: string, fallback = 0): number =>
    element.hasAttribute(name) ? Number(element.getAttribute(name)) : fallback;
  const text = (element: Element, name: string): string => element.getAttribute(name) ?? "";
  const children = (element: Element, tag: string): Element[] =>
    [...element.children].filter((child) => child.tagName === tag);

  const index = new Map<string, PlanObjectKind>();
  const rooms = children(home, "room").map((room) => ({
    id: text(room, "id"),
    name: text(room, "name"),
    level: room.getAttribute("level"),
    points: children(room, "point").map((p): Point => [number(p, "x"), number(p, "y")]),
  }));
  const walls = children(home, "wall").map((wall) => ({
    id: text(wall, "id"),
    start: [number(wall, "xStart"), number(wall, "yStart")] as Point,
    end: [number(wall, "xEnd"), number(wall, "yEnd")] as Point,
    height: number(wall, "height", number(home, "wallHeight")),
  }));
  const pieces: PlanPiece[] = [];
  const addPieces = (parent: Element): void => {
    for (const element of [...parent.children].filter((child) => PIECE_TAGS.includes(child.tagName))) {
      pieces.push({
        id: text(element, "id"),
        name: text(element, "name"),
        tag: element.tagName,
        topLevel: parent === home,
        visible: element.getAttribute("visible") !== "false",
        x: number(element, "x"),
        y: number(element, "y"),
        angle: number(element, "angle"),
        width: number(element, "width"),
        depth: number(element, "depth"),
        height: number(element, "height"),
      });
      if (element.tagName === "furnitureGroup") addPieces(element);
    }
  };
  addPieces(home);

  for (const wall of walls) index.set(wall.id, "wall");
  for (const room of rooms) index.set(room.id, "room");
  for (const piece of pieces) index.set(piece.id, "furniture");

  const compass = children(home, "compass")[0];
  return {
    rooms,
    pieces,
    walls,
    index,
    levels: children(home, "level").map((level) => text(level, "id")),
    compass: compass
      ? {
          northDirection: number(compass, "northDirection"),
          latitude: number(compass, "latitude"),
          longitude: number(compass, "longitude"),
        }
      : null,
    propertyNames: children(home, "property").map((property) => text(property, "name")),
  };
}

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/'/g, "&apos;")
    .replace(/"/g, "&quot;")
    .replace(/\t/g, "&#9;")
    .replace(/\n/g, "&#10;")
    .replace(/\r/g, "&#13;");
}

export function element(tag: string, attributes: Record<string, string | number | null>): string {
  const list = Object.entries(attributes)
    .filter(([, value]) => value !== null)
    .map(([name, value]) => ` ${name}='${escapeXml(String(value))}'`);
  return `<${tag}${list.join("")}/>`;
}

/** Inserts before the first child of <home> with one of the tags, else at the end. */
export function insertBefore(xml: string, tags: string[], lines: string[]): string {
  if (lines.length === 0) return xml;
  const match = new RegExp(`\\n  <(${tags.join("|")})[\\s/>]`).exec(xml);
  const at = match ? match.index : xml.lastIndexOf("\n</home>");
  if (at < 0) throw new Error("Home.xml has an unknown layout");
  return xml.slice(0, at) + lines.map((line) => `\n  ${line}`).join("") + xml.slice(at);
}

export function insertAfterRoom(xml: string, roomId: string, lines: string[]): string {
  const start = xml.indexOf(`<room id='${roomId}'`);
  const end = xml.indexOf("\n  </room>", start);
  if (start < 0 || end < 0) throw new Error(`Home.xml has no room ${roomId}`);
  const at = end + "\n  </room>".length;
  return xml.slice(0, at) + lines.map((line) => `\n  ${line}`).join("") + xml.slice(at);
}

export function setAttributes(xml: string, tag: string, attributes: Record<string, string>): string {
  const match = new RegExp(`<${tag} [^>]*>`).exec(xml);
  if (!match) throw new Error(`Home.xml has no <${tag}>`);
  let start = match[0];
  for (const [name, value] of Object.entries(attributes)) {
    const attribute = ` ${name}='${escapeXml(value)}'`;
    const old = new RegExp(` ${name}='[^']*'`);
    start = old.test(start) ? start.replace(old, attribute) : start.replace(/\/?>$/, `${attribute}$&`);
  }
  return xml.slice(0, match.index) + start + xml.slice(match.index + match[0].length);
}
