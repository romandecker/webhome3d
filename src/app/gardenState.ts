import type { GardenViewState } from "../garden/gardenView.ts";

/** Checks a stored state of Garden view. A bad value must not break the view. */
export function parseGardenState(value: unknown): GardenViewState | undefined {
  if (!isRecord(value)) return undefined;
  const { stage, month, hour, child, names } = value;
  if (typeof stage !== "string") return undefined;
  if (!Number.isInteger(month) || !isBetween(month, 1, 12) || !isBetween(hour, 5, 23)) return undefined;
  const pose = parsePose(value["pose"]);
  return { stage, month, hour, child: child === true, names: names === true, ...(pose && { pose }) };
}

function parsePose(value: unknown): GardenViewState["pose"] {
  if (!isRecord(value)) return undefined;
  const { x, z, yaw, pitch, height } = value;
  if (!isNumber(x) || !isNumber(z) || !isNumber(yaw) || !isNumber(pitch)) return undefined;
  if (height === undefined) return { x, z, yaw, pitch };
  return isNumber(height) && height > 0 ? { x, z, yaw, pitch, height } : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isBetween(value: unknown, low: number, high: number): value is number {
  return isNumber(value) && value >= low && value <= high;
}
