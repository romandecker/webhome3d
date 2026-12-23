/**
 * Keeps the Recent list and the file cache in step for Drive plans. Every
 * open, Save and reload goes through here (see docs/adr/0009 and 0015).
 * The Recent list is read from storage on each call, because the picker and
 * the viewer both change it.
 */
import { downloadDriveFile } from "./driveDownload.ts";
import { getDriveFileMetadata } from "./driveMetadata.ts";
import type { DriveProvenance } from "./driveProvenance.ts";
import { cacheOpenedFile, pruneFileCache } from "./fileCache.ts";
import {
  loadRecentFiles,
  saveRecentFiles,
  withLastView,
  withRecentFile,
  withoutRecentFile,
  type RecentFile,
} from "./recentFiles.ts";

/**
 * Metadata first, then bytes. If the file changes between the two requests,
 * the stored `modifiedTime` is older than the bytes, never newer. An older
 * value only causes a false "newer version". A newer value would let a Save
 * overwrite changes that the user never saw.
 */
export async function downloadPlan(
  id: string,
  accessToken: string,
): Promise<{ blob: Blob; metadata: DriveProvenance }> {
  const metadata = await getDriveFileMetadata(id, accessToken);
  const blob = await downloadDriveFile(id, accessToken);
  return { blob, metadata };
}

export function toPlanFile(blob: Blob, name: string): File {
  return new File([blob], name, { type: blob.type || "application/octet-stream" });
}

/** Moves a plan to the top of Recent and drops cache entries that left the list. */
export function touchRecentPlan(id: string, name: string): void {
  const files = withRecentFile(loadRecentFiles(), { id, name, lastOpened: Date.now() });
  saveRecentFiles(files);
  void pruneFileCache(files.map((file) => file.id));
}

/** `provenance.modifiedTime` must belong to `blob`. */
export function rememberPlan(provenance: DriveProvenance, blob: Blob): void {
  const { id, name, modifiedTime } = provenance;
  touchRecentPlan(id, name);
  void cacheOpenedFile(id, { blob, name, modifiedTime });
}

/** Removes a plan from Recent and its cached copy. Returns the new list. */
export function forgetRecentPlan(id: string): RecentFile[] {
  const files = withoutRecentFile(loadRecentFiles(), id);
  saveRecentFiles(files);
  void pruneFileCache(files.map((file) => file.id));
  return files;
}

export function getLastView(id: string): string | undefined {
  return loadRecentFiles().find((file) => file.id === id)?.lastView;
}

export function rememberLastView(id: string, view: string): void {
  saveRecentFiles(withLastView(loadRecentFiles(), id, view));
}
