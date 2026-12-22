/**
 * Export and import of garden data as a JSON file, see "Change the garden data"
 * in docs/garden-view.md.
 *
 * This module must not import three.js or the engine.
 */
import { parseGardenData, type PlanIndex, type Point } from "./gardenData.ts";

/** Real garden data has some 10 KB. Larger files are a wrong choice. */
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const WIDTH = 80;

/** The objects of a plan that garden data can name. */
export interface PlanObjects {
  rooms: { id: string; name: string }[];
  furniture: { id: string; name: string }[];
  walls: { id: string; from: Point; to: Point }[];
}

export type ImportCheck =
  | { ok: false; errors: string[] }
  | {
      ok: true;
      /** The text to store in the plan. */
      value: string;
      warnings: string[];
      /** The plan already holds this data. */
      unchanged: boolean;
    };

/** The plan name may be a full path. */
export function exportFileName(planName: string): string {
  const name = planName
    .replace(/^.*[/\\]/, "")
    .replace(/\.sh3d$/i, "")
    .replace(/[:*?"<>|\u0000-\u001f]/g, "-")
    .replace(/^[\s.]+|[\s.]+$/g, "")
    .slice(0, 80);
  return `${name || "plan"}-garden.json`;
}

/**
 * The content of the exported file. A plan without garden data gets a start
 * file. The app ignores `planObjects`. It only shows the IDs that exist.
 */
export function exportText(stored: string | null, objects: PlanObjects): string {
  if (stored === null) return `${format({ version: 1, objects: {}, planObjects: objects }, "")}\n`;
  try {
    return `${format(JSON.parse(stored), "")}\n`;
  } catch {
    return stored;
  }
}

/** Reads a file before anything changes. `stored` is the data that the plan has. */
export function checkImport(text: string, plan: PlanIndex, stored: string | null): ImportCheck {
  const result = parseGardenData(text.replace(/^\ufeff/, ""), plan);
  if (!result.ok) return result;
  // These characters are not safe in the XML of a plan.
  const value = JSON.stringify(result.data).replace(
    /[\u007f-\u009f\ufffe\uffff]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );
  return { ok: true, value, warnings: result.warnings, unchanged: isSame(stored, result.data) };
}

function isSame(stored: string | null, data: unknown): boolean {
  if (stored === null) return false;
  try {
    return JSON.stringify(JSON.parse(stored)) === JSON.stringify(data);
  } catch {
    return false;
  }
}

/** Indented JSON. A value that fits in one line stays in one line. */
function format(value: unknown, indent: string): string {
  if (typeof value !== "object" || value === null) return JSON.stringify(value);
  const isList = Array.isArray(value);
  const inner = `${indent}  `;
  const entries = Object.entries(value).map(
    ([key, entry]) => `${isList ? "" : `${JSON.stringify(key)}: `}${format(entry, inner)}`,
  );
  if (entries.length === 0) return isList ? "[]" : "{}";
  const [open, close] = isList ? ["[", "]"] : ["{ ", " }"];
  const line = `${open}${entries.join(", ")}${close}`;
  // The top level always has one field on each line.
  if (indent !== "" && !line.includes("\n") && indent.length + line.length <= WIDTH) return line;
  return `${isList ? "[" : "{"}\n${inner}${entries.join(`,\n${inner}`)}\n${indent}${isList ? "]" : "}"}`;
}
