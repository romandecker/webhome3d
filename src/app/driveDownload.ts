/**
 * A fetch straight from the browser to Google's own API, not to any server
 * of ours — doesn't change the "no server-side component" decision in
 * docs/adr/0008-cloudflare-pages-via-github-actions.md.
 */
export class DriveFileNotFoundError extends Error {
  constructor(fileId: string) {
    super(`Drive file ${fileId} is no longer accessible`);
    this.name = "DriveFileNotFoundError";
  }
}

/**
 * Shared status-check for every plain-fetch call against the Drive REST API
 * (download, metadata, upload, create) — for a call scoped to an existing
 * `fileId`, a 404/403 always means "this file is gone or we lost access to
 * it" (see DriveFileNotFoundError); pass `null` for calls with no existing
 * file to be missing (e.g. `files.create`), where a 403 means something
 * else entirely (no permission to create, not "not found") and falls
 * through to the generic failure below, labelled with the caller's own
 * operation name.
 */
export function assertOkDriveResponse(
  response: Response,
  fileId: string | null,
  operation: string,
): void {
  if (fileId !== null && (response.status === 404 || response.status === 403)) {
    throw new DriveFileNotFoundError(fileId);
  }
  if (!response.ok) {
    throw new Error(`Drive ${operation} failed: ${response.status} ${response.statusText}`);
  }
}

/**
 * Downloads a Drive file's raw bytes via `files.get?alt=media`. See
 * driveAuth.ts for how `accessToken` is obtained.
 */
export async function downloadDriveFile(
  fileId: string,
  accessToken: string,
): Promise<Blob> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  assertOkDriveResponse(response, fileId, "download");
  return response.blob();
}
