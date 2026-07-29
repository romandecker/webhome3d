import type { Room, RoomController } from "sweethome3dts/SweetHome3D";
import { formatArea, formatLength, getRoomDimensions, type UnitSystem } from "./dimensions.ts";

export type RoomFieldKey =
  | "name"
  | "area"
  | "perimeter"
  | "boundingWidth"
  | "boundingDepth"
  | "pointCount";

export interface RoomField {
  key: RoomFieldKey;
  label: string;
  /** Initial display value — a plain string an `<input>` can round-trip. */
  value: string;
  editable: boolean;
}

export interface RoomFieldModel {
  fields: RoomField[];
}

/**
 * Maps a room's state to the fields the room inspector should render. Name
 * is the only field RoomController owns (ADR-0002: it exposes no geometry at
 * all), so it's read from the controller; every other field is derived from
 * the raw Room — area and bounding box straight from the engine's own
 * accessors, perimeter from the point list (see dimensions.ts). Point count
 * is shown alongside the bounding box so an L-shaped room's larger-than-the-
 * room bounding box reads as a shape, not a bug (issue #14).
 */
export function buildRoomFieldModel(
  controller: RoomController,
  room: Room,
  unit: UnitSystem,
): RoomFieldModel {
  const unitSuffix = unit === "imperial" ? "in" : "cm";
  const dims = getRoomDimensions(room);

  return {
    fields: [
      { key: "name", label: "Name", value: controller.getName() ?? "", editable: true },
      { key: "area", label: "Area", value: formatArea(dims.areaCm2, unit), editable: false },
      {
        key: "perimeter",
        label: `Perimeter (${unitSuffix})`,
        value: formatLength(dims.perimeterCm, unit),
        editable: false,
      },
      {
        key: "boundingWidth",
        label: `Bounding-box width (${unitSuffix})`,
        value: formatLength(dims.boundingWidthCm, unit),
        editable: false,
      },
      {
        key: "boundingDepth",
        label: `Bounding-box depth (${unitSuffix})`,
        value: formatLength(dims.boundingDepthCm, unit),
        editable: false,
      },
      { key: "pointCount", label: "Points", value: String(dims.pointCount), editable: false },
    ],
  };
}

export interface RoomFieldEdit {
  key: RoomFieldKey;
  rawText: string;
}

/**
 * Writes back only the edited name — the only writable field (see
 * ADR-0002); every other field is a read-only derived measurement, never
 * dirtied by the inspector in the first place. Unlike wall/furniture there's
 * nothing to validate: any string, including empty (cleared to null,
 * mirroring furnitureFieldModel's name handling), is an acceptable room name.
 */
export function applyRoomFieldEdits(controller: RoomController, edits: readonly RoomFieldEdit[]): void {
  for (const edit of edits) {
    if (edit.key !== "name") continue;
    const trimmed = edit.rawText.trim();
    controller.setName(trimmed === "" ? null : trimmed);
  }
}
