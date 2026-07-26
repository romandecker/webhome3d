import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadDriveFile, DriveFileNotFoundError } from "./driveDownload.ts";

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

  it("throws DriveFileNotFoundError on 403", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 403, statusText: "Forbidden" }),
    );

    await expect(downloadDriveFile("file-1", "token-abc")).rejects.toBeInstanceOf(
      DriveFileNotFoundError,
    );
  });

  it("throws a generic Error on other failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500, statusText: "Server Error" }),
    );

    await expect(downloadDriveFile("file-1", "token-abc")).rejects.toThrow(/500/);
  });
});
