import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadDriveFile } from "./driveUpload.ts";
import { DriveFileNotFoundError } from "./driveDownload.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("uploadDriveFile", () => {
  it("PATCHes the file's media content with the access token", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, statusText: "OK" });
    vi.stubGlobal("fetch", fetchMock);
    const blob = new Blob(["contents"]);

    await uploadDriveFile("file-1", blob, "token-abc");

    expect(fetchMock).toHaveBeenCalledWith(
      "https://www.googleapis.com/upload/drive/v3/files/file-1?uploadType=media",
      {
        method: "PATCH",
        headers: {
          Authorization: "Bearer token-abc",
          "Content-Type": "application/octet-stream",
        },
        body: blob,
      },
    );
  });

  it("throws DriveFileNotFoundError on 404", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 404, statusText: "Not Found" }),
    );

    await expect(uploadDriveFile("file-1", new Blob(), "token-abc")).rejects.toBeInstanceOf(
      DriveFileNotFoundError,
    );
  });

  it("throws DriveFileNotFoundError on 403", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 403, statusText: "Forbidden" }),
    );

    await expect(uploadDriveFile("file-1", new Blob(), "token-abc")).rejects.toBeInstanceOf(
      DriveFileNotFoundError,
    );
  });

  it("throws a generic Error on other failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500, statusText: "Server Error" }),
    );

    await expect(uploadDriveFile("file-1", new Blob(), "token-abc")).rejects.toThrow(/500/);
  });
});
