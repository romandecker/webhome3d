export interface RecentFile {
  id: string;
  name: string;
  lastOpened: number;
}

const STORAGE_KEY = "webhome3d.recentFiles.v1";

/** Per HANDOFF.md "Google Drive integration decisions". */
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
  return [file, ...rest].slice(0, MAX_RECENT_FILES);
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
  return parsed.filter(isRecentFile).slice(0, MAX_RECENT_FILES);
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
