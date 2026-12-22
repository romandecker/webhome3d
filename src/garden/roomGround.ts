/** What the floor of a room becomes in one stage. */
import { isInStage, resolveByStage, SURFACES, type ObjectEntry } from "./gardenData.ts";

export type Surface = (typeof SURFACES)[number];
export type Paint = Surface | "lawn" | "mulch" | { color: number };

export interface GroundRoom {
  name: string;
  textureName: string | null;
  floorColor: number | null;
  floorVisible: boolean;
}

export type Ground =
  | { kind: "none" }
  /** Floor and ceiling at floor level, built by the engine. */
  | { kind: "indoor" }
  /** An outdoor floor with its own texture, at floor level. */
  | { kind: "floor" }
  | { kind: "paint"; paint: Paint }
  | { kind: "bed"; planting: Record<string, number>; underplanting: Record<string, number>; density: number }
  /** A raised floor outside, for example a terrace. `top` is in cm from the floor. */
  | { kind: "slab"; surface: Surface; top: number };

const SLAB_TOPS: Partial<Record<Surface, number>> = { terraceTiles: -2, concrete: -10 };
const NAMES: [RegExp, Paint][] = [
  [/grass|lawn|rasen|wiese/i, "lawn"],
  [/pebble|gravel|kies|splitt|schotter/i, "gravel"],
  [/mulch|soil|baumscheibe|\bbeet/i, "mulch"],
];

export function groundOf(
  room: GroundRoom,
  entry: ObjectEntry | undefined,
  stage: string,
  place: { indoor: boolean; atHouse: boolean },
): Ground {
  if (entry && !isInStage(entry, stage)) return { kind: "none" };
  if (place.indoor) return { kind: "indoor" };
  if (entry) {
    const type = resolveByStage(entry.type, stage);
    if (type === "bed") {
      return {
        kind: "bed",
        planting: resolveByStage(entry.planting, stage) ?? {},
        underplanting: resolveByStage(entry.underplanting, stage) ?? {},
        density: entry.density ?? 1,
      };
    }
    if (type === "surface") {
      const surface = resolveByStage(entry.surface, stage);
      if (!(SURFACES as readonly string[]).includes(surface ?? "")) return { kind: "none" };
      const top = SLAB_TOPS[surface as Surface];
      return top !== undefined && place.atHouse
        ? { kind: "slab", surface: surface as Surface, top }
        : { kind: "paint", paint: surface as Surface };
    }
    // An entry with only stages marks the room of a hollow. It has no surface.
    if (entry.type === undefined) return { kind: "none" };
  }
  if (!room.floorVisible) return { kind: "none" };
  const label = `${room.name} ${room.textureName ?? ""}`;
  const named = NAMES.find(([pattern]) => pattern.test(label));
  if (named) return { kind: "paint", paint: named[1] };
  if (room.textureName !== null) return { kind: "floor" };
  if (room.floorColor !== null) return { kind: "paint", paint: { color: room.floorColor } };
  return { kind: "paint", paint: "lawn" };
}
