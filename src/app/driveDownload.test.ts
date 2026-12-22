import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadDriveFile, DriveFileNotFoundError } from "./driveDownload.ts";
import { driveError } from "./driveTestResponses.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("downloadDriveFile", () => {
  it("returns the response body as a Blob on success", async () => {
    const blob = new Blob(["contents"]);
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: "OK",
      blob: () => Promise.resolve(blob),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await downloadDriveFile("file-1", "token-abc");

    expect(result).toBe(blob);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://www.googleapis.com/drive/v3/files/file-1?alt=media",
      { headers: { Authorization: "Bearer token-abc" } },
    );
  });

  it("throws DriveFileNotFoundError on 404", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 404, statusText: "Not Found" }),
    );

    await expect(downloadDriveFile("file-1", "token-abc")).rejects.toBeInstanceOf(
      DriveFileNotFoundError,
    );
  });

  it.each(["insufficientFilePermissions", "appNotAuthorizedToFile"])(
    "throws DriveFileNotFoundError on 403 %s",
    async (reason) => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(driveError(403, reason)));

      await expect(downloadDriveFile("file-1", "token-abc")).rejects.toBeInstanceOf(
        DriveFileNotFoundError,
      );
    },
  );

  it.each([
    "rateLimitExceeded",
    "userRateLimitExceeded",
    "dailyLimitExceeded",
    "sharingRateLimitExceeded",
  ])("reports a 403 %s as a limit, not as a missing file", async (reason) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(driveError(403, reason)));

    const error = await downloadDriveFile("file-1", "token-abc").catch((e: unknown) => e);

    expect(error).not.toBeInstanceOf(DriveFileNotFoundError);
    expect(String(error)).toContain("limit was reached. Try again later.");
  });

  it.each([
    ["an unknown reason", () => driveError(403, "somethingNew")],
    ["no reason", () => driveError(403)],
    ["a body that is not JSON", () => new Response("<html>", { status: 403 })],
    ["JSON of another shape", () => new Response("null", { status: 403 })],
    ["an empty body", () => new Response(null, { status: 403 })],
  ])("reports a 403 with %s as temporary", async (_, response) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response()));

    const error = await downloadDriveFile("file-1", "token-abc").catch((e: unknown) => e);

    expect(error).not.toBeInstanceOf(DriveFileNotFoundError);
    expect(String(error)).toContain("Try again later.");
  });

  it("throws a generic Error on other failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500, statusText: "Server Error" }),
    );

    await expect(downloadDriveFile("file-1", "token-abc")).rejects.toThrow(/500/);
  });
});
