import type { HomeFurnitureController } from "sweethome3dts/SweetHome3D";
import {
  isLengthWithinBounds,
  lengthToEditableValue,
  parseLength,
  type EngineLengthUnit,
  type UnitSystem,
} from "./dimensions.ts";

export type FurnitureFieldKey =
  | "name"
  | "x"
  | "y"
  | "elevation"
  | "angle"
  | "width"
  | "depth"
  | "height";

export interface FurnitureField {
  key: FurnitureFieldKey;
  kind: "text" | "length" | "angle";
  label: string;
  /** Initial display value — a plain string an `<input>` can round-trip. */
  value: string;
  editable: boolean;
}

export interface FurnitureFieldModel {
  fields: FurnitureField[];
  showKeepProportionsToggle: boolean;
  keepProportions: boolean;
}

/**
 * The engine's own property-key strings, as checked by
 * HomeFurnitureController.isPropertyEditable() (see e.g. JSViewFactory.js's
 * desktop furniture dialog, which checks the same keys) — used to decide
 * whether a field applies at all, independent of isResizable() below, which
 * further gates *editability* of the size fields once a field is already
 * known to apply.
 */
const PROPERTY_KEYS: Record<FurnitureFieldKey, string> = {
  name: "NAME",
  x: "X",
  y: "Y",
  elevation: "ELEVATION",
  angle: "ANGLE_IN_DEGREES",
  width: "WIDTH",
  depth: "DEPTH",
  height: "HEIGHT",
};

/** Maps a controller's current state to the fields the furniture inspector should render. */
export function buildFurnitureFieldModel(
  controller: HomeFurnitureController,
  unit: UnitSystem,
): FurnitureFieldModel {
  const unitSuffix = unit === "imperial" ? "in" : "cm";
  const resizable = controller.isResizable();
  const fields: FurnitureField[] = [];

  const addField = (
    key: FurnitureFieldKey,
    kind: FurnitureField["kind"],
    label: string,
    value: string,
    editable: boolean,
  ): void => {
    if (!controller.isPropertyEditable(PROPERTY_KEYS[key])) return;
    fields.push({ key, kind, label, value, editable });
  };

  const lengthValue = (cm: number | null): string =>
    String(lengthToEditableValue(cm ?? 0, unit));

  addField("name", "text", "Name", controller.getName() ?? "", true);
  addField("x", "length", `X (${unitSuffix})`, lengthValue(controller.getX()), true);
  addField("y", "length", `Y (${unitSuffix})`, lengthValue(controller.getY()), true);
  addField(
    "elevation",
    "length",
    `Elevation (${unitSuffix})`,
    lengthValue(controller.getElevation()),
    true,
  );
  addField("angle", "angle", "Angle (°)", String(round1(controller.getAngleInDegrees() ?? 0)), true);
  addField("width", "length", `Width (${unitSuffix})`, lengthValue(controller.getWidth()), resizable);
  addField("depth", "length", `Depth (${unitSuffix})`, lengthValue(controller.getDepth()), resizable);
  addField(
    "height",
    "length",
    `Height (${unitSuffix})`,
    lengthValue(controller.getHeight()),
    resizable,
  );

  return {
    fields,
    showKeepProportionsToggle: controller.isPropertyEditable("PROPORTIONAL"),
    keepProportions: controller.isProportional(),
  };
}

export interface FurnitureFieldEdit {
  key: FurnitureFieldKey;
  rawText: string;
}

export type ApplyFurnitureFieldEditsResult =
  | { ok: true }
  | { ok: false; invalidKeys: FurnitureFieldKey[] };

const LENGTH_SETTERS = {
  x: (controller: HomeFurnitureController, valueCm: number) => controller.setX(valueCm),
  y: (controller: HomeFurnitureController, valueCm: number) => controller.setY(valueCm),
  elevation: (controller: HomeFurnitureController, valueCm: number) =>
    controller.setElevation(valueCm),
  width: (controller: HomeFurnitureController, valueCm: number) => controller.setWidth(valueCm),
  depth: (controller: HomeFurnitureController, valueCm: number) => controller.setDepth(valueCm),
  height: (controller: HomeFurnitureController, valueCm: number) => controller.setHeight(valueCm),
} as const satisfies Partial<
  Record<FurnitureFieldKey, (controller: HomeFurnitureController, valueCm: number) => void>
>;

function isLengthFieldKey(key: FurnitureFieldKey): key is keyof typeof LENGTH_SETTERS {
  return key in LENGTH_SETTERS;
}

/**
 * X/Y allow negative coordinates and elevation is capped at a tenth of the
 * unit's own maximum length, not its full range — mirrors the bounds the
 * vendor's own furniture dialog sets per field (see JSViewFactory.js's
 * xInput/yInput/elevationInput vs. widthInput/depthInput/heightInput), which
 * a single shared min/max would get wrong for exactly these three fields.
 */
const LENGTH_FIELD_BOUNDS: Record<
  keyof typeof LENGTH_SETTERS,
  (lengthUnit: EngineLengthUnit) => { min: number; max: number }
> = {
  x: (lengthUnit) => ({ min: -lengthUnit.getMaximumLength(), max: lengthUnit.getMaximumLength() }),
  y: (lengthUnit) => ({ min: -lengthUnit.getMaximumLength(), max: lengthUnit.getMaximumLength() }),
  elevation: (lengthUnit) => ({ min: 0, max: lengthUnit.getMaximumElevation() }),
  width: (lengthUnit) => ({ min: lengthUnit.getMinimumLength(), max: lengthUnit.getMaximumLength() }),
  depth: (lengthUnit) => ({ min: lengthUnit.getMinimumLength(), max: lengthUnit.getMaximumLength() }),
  height: (lengthUnit) => ({ min: lengthUnit.getMinimumLength(), max: lengthUnit.getMaximumLength() }),
};

/**
 * Writes back only the edited fields, atomically: if any edit is invalid,
 * nothing is applied at all (including keepProportions), so the caller can
 * surface every invalid field at once rather than leaving the piece in a
 * partially-edited state. An untouched field is never read here, so its
 * stored value on the piece is left at full precision — see modifyFurniture()
 * in the vendored HomeFurnitureController, which likewise only writes a
 * property back when the controller's own field for it is non-null.
 */
export function applyFurnitureFieldEdits(
  controller: HomeFurnitureController,
  edits: readonly FurnitureFieldEdit[],
  unit: UnitSystem,
  lengthUnit: EngineLengthUnit,
  keepProportions?: boolean,
): ApplyFurnitureFieldEditsResult {
  const invalidKeys: FurnitureFieldKey[] = [];
  const writes: Array<() => void> = [];

  for (const edit of edits) {
    if (edit.key === "name") {
      const trimmed = edit.rawText.trim();
      writes.push(() => controller.setName(trimmed === "" ? null : trimmed));
    } else if (edit.key === "angle") {
      const degrees = parseAngleDegrees(edit.rawText);
      if (degrees === null) {
        invalidKeys.push(edit.key);
        continue;
      }
      writes.push(() => controller.setAngleInDegrees(degrees));
    } else if (isLengthFieldKey(edit.key)) {
      const cm = parseLength(edit.rawText, unit);
      const { min, max } = LENGTH_FIELD_BOUNDS[edit.key](lengthUnit);
      if (cm === null || !isLengthWithinBounds(cm, min, max)) {
        invalidKeys.push(edit.key);
        continue;
      }
      const setter = LENGTH_SETTERS[edit.key];
      writes.push(() => setter(controller, cm));
    }
  }

  if (invalidKeys.length > 0) return { ok: false, invalidKeys };

  for (const write of writes) write();
  if (keepProportions !== undefined) controller.setProportional(keepProportions);
  return { ok: true };
}

function parseAngleDegrees(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const value = Number(trimmed);
  if (!Number.isFinite(value)) return null;
  if (value < 0 || value > 360) return null;
  return value;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}
