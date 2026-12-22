import { DriveFileNotFoundError } from "./driveDownload.ts";
import { getDriveFileMetadata } from "./driveMetadata.ts";
import type { DriveProvenance } from "./driveProvenance.ts";

/**
 * How an open cached copy compares with Drive (see docs/adr/0015).
 * "unknown" means that sign-in or the network failed.
 */
export type Freshness = "current" | "newer" | "gone" | "unknown";

/**
 * Takes the token as a promise: the caller must request it in the user's tap
 * (see driveAuth.ts), but must not wait for it to open the plan. Never
 * rejects, and never downloads the file.
 */
export async function checkFreshness(
  opened: DriveProvenance,
  accessToken: Promise<string>,
): Promise<Freshness> {
  try {
    const latest = await getDriveFileMetadata(opened.id, await accessToken);
    return latest.modifiedTime === opened.modifiedTime ? "current" : "newer";
  } catch (error) {
    if (error instanceof DriveFileNotFoundError) return "gone";
    console.error("Could not check for a newer version", error);
    return "unknown";
  }
}
