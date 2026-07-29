import { DriveFileNotFoundError } from "./driveDownload.ts";
import type { DriveProvenance } from "./driveProvenance.ts";

/**
 * Fetches a Drive file's id/name/modifiedTime via `files.get` — the shape
 * is exactly docs/adr/0011's DriveProvenance, so callers can pass this
 * straight through rather than re-mapping it. Called alongside
 * downloadDriveFile so both a search-result open and a Recent-list reopen
 * get a fresh `modifiedTime` — recentFiles.ts doesn't store one, and even
 * if it did it would be stale by the time this session needs it for
 * docs/adr/0012's conflict check.
 */
export async function getDriveFileMetadata(
  fileId: string,
  accessToken: string,
): Promise<DriveProvenance> {
  const params = new URLSearchParams({ fields: "id,name,modifiedTime" });
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?${params.toString()}`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (response.status === 404 || response.status === 403) {
    throw new DriveFileNotFoundError(fileId);
  }
  if (!response.ok) {
    throw new Error(`Drive metadata fetch failed: ${response.status} ${response.statusText}`);
  }
  return response.json() as Promise<DriveProvenance>;
}
