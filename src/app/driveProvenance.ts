import type { Freshness } from "./freshness.ts";

/**
 * Identifies a plan as having been opened from Google Drive, threaded from
 * the picker (search result or Recent-list click) through the
 * `file-selected` event into the viewer, which holds it for the life of the
 * session. Plans opened via the local file picker carry no provenance
 * (`null`) — see docs/adr/0011-drive-write-back-uses-existing-scope-and-homerecorder.md.
 *
 * `modifiedTime` always belongs to the bytes of the open plan: from Drive for
 * a download, from the cache entry for a cached copy (docs/adr/0015). This
 * keeps docs/adr/0012's conflict check accurate.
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
  /** Set only for a cached copy: the background comparison with Drive. */
  freshness?: Promise<Freshness>;
}
