import { assertOkDriveResponse } from "./driveDownload.ts";

/**
 * Uploads new content for an existing Drive file via `files.update`
 * (media-only upload, no metadata change) — see
 * docs/adr/0011-drive-write-back-uses-existing-scope-and-homerecorder.md.
 * Always overwrites unconditionally, with no `modifiedTime` precondition
 * check — issue #31 (this function's only caller today) explicitly scopes
 * ADR-0012's conflict guard to a later ticket (#32).
 */
export async function uploadDriveFile(
  fileId: string,
  content: Blob,
  accessToken: string,
): Promise<void> {
  const url = `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?uploadType=media`;
  const response = await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/octet-stream",
    },
    body: content,
  });

  assertOkDriveResponse(response, fileId, "upload");
}
