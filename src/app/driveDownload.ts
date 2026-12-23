import { driveFetch } from "./driveAuth.ts";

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
 * The 403 reasons that mean the user cannot open this file. Drive also sends
 * 403 for rate and quota limits, so any other reason is a failure that can
 * pass. See https://developers.google.com/workspace/drive/api/guides/handle-errors
 */
const NO_ACCESS_REASONS = new Set(["appNotAuthorizedToFile", "insufficientFilePermissions"]);

const LIMIT_REASONS = new Set([
  "dailyLimitExceeded",
  "rateLimitExceeded",
  "sharingRateLimitExceeded",
  "userRateLimitExceeded",
]);

export type DriveOperation = "download" | "metadata fetch" | "upload" | "create" | "search";

/**
 * Shared status check for the Drive REST calls on one file (download,
 * metadata, upload, create). Await it: it reads the body of a 403.
 *
 * A call on an existing `fileId` throws DriveFileNotFoundError for a 404, or
 * for a read that gets a 403 with a no-access reason. An upload never does so
 * on a 403: a user who may only read the file gets
 * `insufficientFilePermissions` there. Pass `null` for calls with no existing
 * file (`files.create`).
 */
export async function assertOkDriveResponse(
  response: Response,
  fileId: string | null,
  operation: DriveOperation,
): Promise<void> {
  if (response.ok) return;
  if (fileId !== null && response.status === 404) {
    throw new DriveFileNotFoundError(fileId);
  }
  const failure = `Google Drive ${operation} failed`;
  if (response.status === 401) {
    throw new Error(`${failure}: the Google sign-in is no longer valid. Sign in again.`);
  }
  if (response.status !== 403) {
    throw new Error(`${failure}: ${response.status} ${response.statusText}`);
  }

  const reason = await readErrorReason(response);
  if (fileId !== null && reason !== undefined && NO_ACCESS_REASONS.has(reason)) {
    if (operation !== "upload") throw new DriveFileNotFoundError(fileId);
    throw new Error(`${failure}: you do not have permission to change this file.`);
  }
  if (reason === "storageQuotaExceeded") {
    throw new Error(`${failure}: your Google Drive storage is full.`);
  }
  if (reason !== undefined && LIMIT_REASONS.has(reason)) {
    throw new Error(`${failure}: the rate or quota limit was reached. Try again later.`);
  }
  throw new Error(`${failure}: 403 ${reason ?? "without a reason"}. Try again later.`);
}

/** `error.errors[0].reason` of a Drive error body, if the body has one. */
async function readErrorReason(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.json()) as { error?: { errors?: { reason?: unknown }[] } };
    const reason = body.error?.errors?.[0]?.reason;
    return typeof reason === "string" ? reason : undefined;
  } catch {
    return undefined;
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
  const response = await driveFetch(url, accessToken);

  await assertOkDriveResponse(response, fileId, "download");
  return response.blob();
}
