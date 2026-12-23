import { parseGardenState } from "./gardenState.ts";
import type { GardenViewState } from "../garden/gardenView.ts";

export interface RecentFile {
  id: string;
  name: string;
  lastOpened: number;
  /**
   * The view that was open last (see docs/adr/0015). A free string, so that
   * an entry with a view this build does not know stays valid.
   */
  lastView?: string;
  /** Where the visitor was in Garden view, and the month and the time. */
  gardenState?: GardenViewState;
}

const STORAGE_KEY = "webhome3d.recentFiles.v1";

/** See docs/adr/0009-google-drive-oauth-and-search.md. */
const MAX_RECENT_FILES = 10;

type ReadableStorage = Pick<Storage, "getItem">;
type WritableStorage = Pick<Storage, "setItem">;

/**
 * `storage` defaults to `localStorage`, injectable so this stays testable
 * without a DOM environment — same seam as settings.ts/dimensions.ts.
 */
export function loadRecentFiles(
  storage: ReadableStorage = localStorage,
): RecentFile[] {
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return sanitizeRecentFiles(parsed);
  } catch {
    return [];
  }
}

export function saveRecentFiles(
  files: RecentFile[],
  storage: WritableStorage = localStorage,
): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(files));
}

/**
 * Moves `file` to the front of the list (adding it if new, replacing any
 * existing entry with the same id rather than duplicating it), dropping
 * anything past MAX_RECENT_FILES.
 */
export function withRecentFile(
  files: RecentFile[],
  file: RecentFile,
): RecentFile[] {
  const rest = files.filter((existing) => existing.id !== file.id);
  const known = files.find((existing) => existing.id === file.id);
  return [{ ...known, ...file }, ...rest].slice(0, MAX_RECENT_FILES);
}

export function withLastView(files: RecentFile[], id: string, lastView: string): RecentFile[] {
  return files.map((file) => (file.id === id ? { ...file, lastView } : file));
}

export function withGardenState(files: RecentFile[], id: string, gardenState: GardenViewState): RecentFile[] {
  return files.map((file) => (file.id === id ? { ...file, gardenState } : file));
}

/** Removes an entry, e.g. after Drive reports the file is no longer accessible. */
export function withoutRecentFile(
  files: RecentFile[],
  id: string,
): RecentFile[] {
  return files.filter((existing) => existing.id !== id);
}

function sanitizeRecentFiles(parsed: unknown): RecentFile[] {
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isRecentFile).slice(0, MAX_RECENT_FILES).map(withValidDetails);
}

function isRecentFile(value: unknown): value is RecentFile {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as RecentFile).id === "string" &&
    typeof (value as RecentFile).name === "string" &&
    typeof (value as RecentFile).lastOpened === "number"
  );
}

/** A bad `lastView` or `gardenState` must not remove the whole entry. */
function withValidDetails(file: RecentFile): RecentFile {
  const { lastView, gardenState, ...rest } = file;
  const validState = parseGardenState(gardenState);
  return {
    ...rest,
    ...(typeof lastView === "string" && { lastView }),
    ...(validState && { gardenState: validState }),
  };
}
