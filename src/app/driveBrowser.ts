import { driveFetch } from "./driveAuth.ts";
import { assertOkDriveResponse } from "./driveDownload.ts";

export interface DriveSearchResult {
  id: string;
  name: string;
}

/**
 * Flat search rather than folder navigation (see docs/adr/0009) — no
 * pagination beyond this cap, since a personal
 * Drive's number of `.sh3d` files is expected to be small.
 */
const RESULT_LIMIT = 25;

/**
 * Searches the whole Drive (not just app-created/app-granted files — this
 * requires the full `drive` scope, see driveAuth.ts) for `.sh3d` files whose
 * name also contains `searchTerm`. An empty `searchTerm` lists the most
 * recently viewed `.sh3d` files.
 */
export async function searchDriveFiles(
  accessToken: string,
  searchTerm: string,
): Promise<DriveSearchResult[]> {
  const clauses = ["trashed = false", `name contains '${escapeQueryValue(".sh3d")}'`];
  const trimmedTerm = searchTerm.trim();
  if (trimmedTerm !== "") {
    clauses.push(`name contains '${escapeQueryValue(trimmedTerm)}'`);
  }

  const params = new URLSearchParams({
    q: clauses.join(" and "),
    fields: "files(id,name)",
    pageSize: String(RESULT_LIMIT),
    orderBy: "viewedByMeTime desc",
  });

  const response = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken,
  );
  await assertOkDriveResponse(response, null, "search");

  const data = (await response.json()) as { files?: DriveSearchResult[] };
  return data.files ?? [];
}

/** Escapes a value for use inside a single-quoted Drive API query string literal. */
function escapeQueryValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}
