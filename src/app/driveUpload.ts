import { assertOkDriveResponse } from "./driveDownload.ts";

/** The Drive fields callers need back after a write to advance docs/adr/0012's conflict-check baseline. */
interface DriveWriteResult {
  modifiedTime: string;
}

/**
 * Uploads new content for an existing Drive file via `files.update`
 * (media-only upload, no metadata change) — see
 * docs/adr/0011-drive-write-back-uses-existing-scope-and-homerecorder.md. The
 * caller (viewerScreen.ts) is responsible for docs/adr/0012's conflict check
 * before calling this — this function always overwrites unconditionally.
 * Requests the new `modifiedTime` back so the caller can advance its
 * conflict-check baseline; otherwise the very next save would see this
 * write's own timestamp change as a spurious conflict.
 */
export async function uploadDriveFile(
  fileId: string,
  content: Blob,
  accessToken: string,
): Promise<DriveWriteResult> {
  const params = new URLSearchParams({ uploadType: "media", fields: "modifiedTime" });
  const url = `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(fileId)}?${params.toString()}`;
  const response = await fetch(url, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/octet-stream",
    },
    body: content,
  });

  await assertOkDriveResponse(response, fileId, "upload");
  return response.json() as Promise<DriveWriteResult>;
}

/** Arbitrary but fixed — only needs to not collide with the JSON metadata or the `.sh3d` zip bytes it wraps. */
const MULTIPART_BOUNDARY = "webhome3d-drive-upload-boundary";

/**
 * Creates a brand-new Drive file via `files.create` (multipart: JSON name
 * metadata + binary content in one request) — the "save my edits as a new
 * file" conflict-resolution choice from docs/adr/0012. Never touches the
 * original file this session was opened from.
 */
export async function createDriveFile(
  name: string,
  content: Blob,
  accessToken: string,
): Promise<{ id: string } & DriveWriteResult> {
  const params = new URLSearchParams({ uploadType: "multipart", fields: "id,modifiedTime" });
  const url = `https://www.googleapis.com/upload/drive/v3/files?${params.toString()}`;
  const body = new Blob([
    `--${MULTIPART_BOUNDARY}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name })}\r\n`,
    `--${MULTIPART_BOUNDARY}\r\nContent-Type: application/octet-stream\r\n\r\n`,
    content,
    `\r\n--${MULTIPART_BOUNDARY}--`,
  ]);

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": `multipart/related; boundary=${MULTIPART_BOUNDARY}`,
    },
    body,
  });

  await assertOkDriveResponse(response, null, "create");
  return response.json() as Promise<{ id: string } & DriveWriteResult>;
}
