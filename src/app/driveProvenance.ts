/**
 * Identifies a plan as having been opened from Google Drive, threaded from
 * the picker (search result or Recent-list click) through the
 * `file-selected` event into the viewer, which holds it for the life of the
 * session. Plans opened via the local file picker carry no provenance
 * (`null`) — see docs/adr/0011-drive-write-back-uses-existing-scope-and-homerecorder.md.
 *
 * `modifiedTime` is fetched fresh from Drive at open time (not read from
 * recentFiles.ts, which doesn't store it) so docs/adr/0012's conflict check
 * has an accurate baseline.
 */
export interface DriveProvenance {
  id: string;
  name: string;
  modifiedTime: string;
}

/** Detail carried by the `file-selected` custom event. */
export interface FileSelectedDetail {
  file: File;
  driveProvenance: DriveProvenance | null;
}
