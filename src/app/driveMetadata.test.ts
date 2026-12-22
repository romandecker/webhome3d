import { afterEach, describe, expect, it, vi } from "vitest";
import { getDriveFileMetadata } from "./driveMetadata.ts";
import { DriveFileNotFoundError } from "./driveDownload.ts";
import { driveError } from "./driveTestResponses.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("getDriveFileMetadata", () => {
  it("returns id/name/modifiedTime on success", async () => {
    const metadata = { id: "file-1", name: "House.sh3d", modifiedTime: "2026-01-01T00:00:00.000Z" };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: "OK",
      json: () => Promise.resolve(metadata),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await getDriveFileMetadata("file-1", "token-abc");

    expect(result).toEqual(metadata);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new URL(url).pathname).toBe("/drive/v3/files/file-1");
    expect(new URL(url).searchParams.get("fields")).toBe("id,name,modifiedTime");
    expect(init).toEqual({ headers: { Authorization: "Bearer token-abc" } });
  });

  it("throws DriveFileNotFoundError on 404", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 404, statusText: "Not Found" }),
    );

    await expect(getDriveFileMetadata("file-1", "token-abc")).rejects.toBeInstanceOf(
      DriveFileNotFoundError,
    );
  });

  it("throws DriveFileNotFoundError on 403 insufficientFilePermissions", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(driveError(403, "insufficientFilePermissions")),
    );

    await expect(getDriveFileMetadata("file-1", "token-abc")).rejects.toBeInstanceOf(
      DriveFileNotFoundError,
    );
  });

  it("does not report a rate limit as a missing file", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(driveError(403, "userRateLimitExceeded")),
    );

    const error = await getDriveFileMetadata("file-1", "token-abc").catch((e: unknown) => e);

    expect(error).not.toBeInstanceOf(DriveFileNotFoundError);
    expect(String(error)).toContain("limit was reached");
  });

  it("throws a generic Error on other failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500, statusText: "Server Error" }),
    );

    await expect(getDriveFileMetadata("file-1", "token-abc")).rejects.toThrow(/500/);
  });
});
