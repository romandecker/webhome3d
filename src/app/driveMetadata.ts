import { assertOkDriveResponse } from "./driveDownload.ts";
import type { DriveProvenance } from "./driveProvenance.ts";

/**
 * Fetches a Drive file's id/name/modifiedTime via `files.get`. The shape is
 * exactly docs/adr/0011's DriveProvenance, so callers can pass it straight
 * through.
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

  await assertOkDriveResponse(response, fileId, "metadata fetch");
  return response.json() as Promise<DriveProvenance>;
}
