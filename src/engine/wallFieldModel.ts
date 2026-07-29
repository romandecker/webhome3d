import { WallController, type Wall } from "sweethome3dts/SweetHome3D";
import {
  isLengthWithinBounds,
  lengthToEditableValue,
  parseLength,
  type EngineLengthUnit,
  type UnitSystem,
} from "./dimensions.ts";

export type WallFieldKey =
  | "xStart"
  | "yStart"
  | "xEnd"
  | "yEnd"
  | "distance"
  | "thickness"
  | "height"
  | "heightAtStart"
  | "heightAtEnd";

export interface WallField {
  key: WallFieldKey;
  label: string;
  /** Initial display value — a plain string an `<input>` can round-trip. Empty for an inherited height, so it never reads as an explicit stored number. */
  value: string;
  /** Only meaningful for "height": true when the wall has no explicit height of its own and is inheriting the plan's default. */
  inherited?: boolean;
}

export interface WallFieldModel {
  fields: WallField[];
  /** Read-only, in degrees; null when there's nothing worth showing (a straight wall has no arc). */
  arcExtentDegrees: number | null;
}

/**
 * Maps a wall controller's current state to the fields the wall inspector
 * should render. Unlike furniture's field model, there's no
 * isPropertyEditable gate to consult — WallController has none — so every
 * field always applies; the only branching is rectangular vs. sloping
 * height (see ADR-0002 and issue #13).
 */
export function buildWallFieldModel(
  controller: WallController,
  wall: Wall,
  unit: UnitSystem,
): WallFieldModel {
  const unitSuffix = unit === "imperial" ? "in" : "cm";
  const lengthValue = (cm: number | null): string => String(lengthToEditableValue(cm ?? 0, unit));

  const fields: WallField[] = [
    { key: "xStart", label: `Start X (${unitSuffix})`, value: lengthValue(controller.getXStart()) },
    { key: "yStart", label: `Start Y (${unitSuffix})`, value: lengthValue(controller.getYStart()) },
    { key: "xEnd", label: `End X (${unitSuffix})`, value: lengthValue(controller.getXEnd()) },
    { key: "yEnd", label: `End Y (${unitSuffix})`, value: lengthValue(controller.getYEnd()) },
    {
      key: "distance",
      label: `Distance between end points (${unitSuffix})`,
      value: lengthValue(controller.getDistanceToEndPoint()),
    },
    { key: "thickness", label: `Thickness (${unitSuffix})`, value: lengthValue(controller.getThickness()) },
  ];

  if (controller.getShape() === WallController.WallShape.SLOPING_WALL) {
    fields.push(
      {
        key: "heightAtStart",
        label: `Height at start (${unitSuffix})`,
        value: lengthValue(controller.getSlopingWallHeightAtStart()),
      },
      {
        key: "heightAtEnd",
        label: `Height at end (${unitSuffix})`,
        value: lengthValue(controller.getSlopingWallHeightAtEnd()),
      },
    );
  } else {
    // A sloping (trapezoidal) wall always has an explicit height at both
    // ends (Wall.isTrapezoidal() requires both to be non-null) — only a
    // rectangular wall's single height can be null, inheriting the plan's
    // default (home.getWallHeight()). WallController itself always resolves
    // that default for a single-wall selection (see its updateProperties()),
    // so getRectangularWallHeight() can never tell "inherited" apart from
    // "explicit and happens to equal the default" — the same gap ADR-0002
    // already names for Room (its controller "exposes ... no geometry at
    // all", so room measurements come from the Room model directly): here
    // the controller exposes the height, just not this one distinction, so
    // the raw Wall is read for that distinction alone and never written to
    // directly.
    const inherited = wall.getHeight() === null;
    fields.push({
      key: "height",
      label: inherited ? `Height (${unitSuffix}) — inherits plan default` : `Height (${unitSuffix})`,
      value: inherited ? "" : lengthValue(controller.getRectangularWallHeight()),
      inherited,
    });
  }

  const arcExtentDegrees = controller.getArcExtentInDegrees();
  return {
    fields,
    arcExtentDegrees: arcExtentDegrees === null || arcExtentDegrees === 0 ? null : arcExtentDegrees,
  };
}

export interface WallFieldEdit {
  key: WallFieldKey;
  rawText: string;
}

export type ApplyWallFieldEditsResult = { ok: true } | { ok: false; invalidKeys: WallFieldKey[] };

const LENGTH_SETTERS: Record<WallFieldKey, (controller: WallController, valueCm: number) => void> = {
  xStart: (controller, valueCm) => controller.setXStart(valueCm),
  yStart: (controller, valueCm) => controller.setYStart(valueCm),
  xEnd: (controller, valueCm) => controller.setXEnd(valueCm),
  yEnd: (controller, valueCm) => controller.setYEnd(valueCm),
  distance: (controller, valueCm) => controller.setDistanceToEndPoint(valueCm),
  thickness: (controller, valueCm) => controller.setThickness(valueCm),
  height: (controller, valueCm) => controller.setRectangularWallHeight(valueCm),
  heightAtStart: (controller, valueCm) => controller.setSlopingWallHeightAtStart(valueCm),
  heightAtEnd: (controller, valueCm) => controller.setSlopingWallHeightAtEnd(valueCm),
};

/**
 * Start/end coordinates allow negative values (position relative to the
 * plan's origin) and have no floor, mirroring furnitureFieldModel's X/Y —
 * distance, thickness and height must be positive.
 */
const POSITION_KEYS: ReadonlySet<WallFieldKey> = new Set(["xStart", "yStart", "xEnd", "yEnd"]);

function lengthFieldBounds(
  key: WallFieldKey,
  lengthUnit: EngineLengthUnit,
): { min: number; max: number } {
  if (POSITION_KEYS.has(key)) {
    return { min: -lengthUnit.getMaximumLength(), max: lengthUnit.getMaximumLength() };
  }
  return { min: lengthUnit.getMinimumLength(), max: lengthUnit.getMaximumLength() };
}

/**
 * Writes back only the edited fields, atomically — see
 * applyFurnitureFieldEdits for why. The controller's own coupled-field
 * arithmetic does the rest: WallController.setXEnd/setYEnd recompute its
 * distance-to-end-point field, and setDistanceToEndPoint moves the end point
 * along the wall's existing angle — reused rather than reimplemented, per
 * ADR-0002.
 *
 * `heightWasInherited` closes a gap the vendored controller doesn't: unlike
 * every other field, WallController resolves a null (inherited) height to
 * the plan's default the moment it's constructed (see
 * WallController.updateProperties()), so its own getRectangularWallHeight()
 * is never null for a single wall — and modifyWalls() always writes that
 * resolved value back, even when the height field was never touched. Left
 * alone, pressing Apply on an untouched inspector would silently turn every
 * inherited wall into one with an explicit height. When the height started
 * inherited and stays untouched, the controller's height is reset to null
 * right before applying, so modifyWalls() skips writing it (it only writes
 * wall.setHeight() when its own height field is non-null) and the wall
 * stays inherited.
 */
export function applyWallFieldEdits(
  controller: WallController,
  edits: readonly WallFieldEdit[],
  unit: UnitSystem,
  lengthUnit: EngineLengthUnit,
  heightWasInherited = false,
): ApplyWallFieldEditsResult {
  const invalidKeys: WallFieldKey[] = [];
  const writes: Array<() => void> = [];

  for (const edit of edits) {
    const cm = parseLength(edit.rawText, unit);
    const { min, max } = lengthFieldBounds(edit.key, lengthUnit);
    if (cm === null || !isLengthWithinBounds(cm, min, max)) {
      invalidKeys.push(edit.key);
      continue;
    }
    writes.push(() => LENGTH_SETTERS[edit.key](controller, cm));
  }

  if (invalidKeys.length > 0) return { ok: false, invalidKeys };

  const heightEdited = edits.some((edit) => edit.key === "height");
  if (heightWasInherited && !heightEdited) {
    writes.push(() => controller.setRectangularWallHeight(null));
  }

  for (const write of writes) write();
  return { ok: true };
}
