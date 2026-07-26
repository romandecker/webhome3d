import type { UnitSystem } from "../engine/dimensions.js";

export type { UnitSystem };

export interface AppSettings {
  unit: UnitSystem;
  showBackgroundImage: boolean;
  /** 0 (fully transparent) to 1 (fully opaque). */
  backgroundImageOpacity: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  unit: "metric",
  showBackgroundImage: false,
  backgroundImageOpacity: 0.7,
};

const STORAGE_KEY = "webhome3d.settings.v1";

type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "setItem">;

/**
 * `storage` defaults to `localStorage`, injectable so this stays testable
 * without a DOM environment (vitest.config.ts runs tests under Node) — same
 * DOM-free-helper seam dimensions.ts already established.
 */
export function loadSettings(
  storage: ReadableStorage = localStorage,
): AppSettings {
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) {
    return { ...DEFAULT_SETTINGS };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return sanitizeSettings(parsed);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(
  settings: AppSettings,
  storage: WritableStorage = localStorage,
): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

function sanitizeSettings(parsed: unknown): AppSettings {
  const candidate =
    typeof parsed === "object" && parsed !== null
      ? (parsed as Partial<AppSettings>)
      : {};
  return {
    unit: candidate.unit === "imperial" ? "imperial" : "metric",
    showBackgroundImage: candidate.showBackgroundImage === true,
    backgroundImageOpacity: sanitizeOpacity(candidate.backgroundImageOpacity),
  };
}

function sanitizeOpacity(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_SETTINGS.backgroundImageOpacity;
  }
  return Math.min(1, Math.max(0, value));
}
