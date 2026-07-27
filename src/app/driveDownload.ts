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

  if (response.status === 404 || response.status === 403) {
    throw new DriveFileNotFoundError(fileId);
  }
  if (!response.ok) {
    throw new Error(`Drive download failed: ${response.status} ${response.statusText}`);
  }
  return response.blob();
}
