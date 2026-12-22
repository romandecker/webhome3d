import { afterEach, describe, expect, it, vi } from "vitest";
import { createDriveFile, uploadDriveFile } from "./driveUpload.ts";
import { DriveFileNotFoundError } from "./driveDownload.ts";
import { driveError } from "./driveTestResponses.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("uploadDriveFile", () => {
  it("PATCHes the file's media content with the access token, requesting the new modifiedTime", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: "OK",
      json: () => Promise.resolve({ modifiedTime: "2026-07-29T00:00:00.000Z" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const blob = new Blob(["contents"]);

    const result = await uploadDriveFile("file-1", blob, "token-abc");

    expect(fetchMock).toHaveBeenCalledWith(
      "https://www.googleapis.com/upload/drive/v3/files/file-1?uploadType=media&fields=modifiedTime",
      {
        method: "PATCH",
        headers: {
          Authorization: "Bearer token-abc",
          "Content-Type": "application/octet-stream",
        },
        body: blob,
      },
    );
    expect(result).toEqual({ modifiedTime: "2026-07-29T00:00:00.000Z" });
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

  it("says that a read-only file cannot be changed, and does not report it as missing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(driveError(403, "insufficientFilePermissions")),
    );

    const error = await uploadDriveFile("file-1", new Blob(), "token-abc").catch(
      (e: unknown) => e,
    );

    expect(error).not.toBeInstanceOf(DriveFileNotFoundError);
    expect(String(error)).toContain("you do not have permission to change this file");
  });

  it.each(["userRateLimitExceeded", "somethingNew"])(
    "does not report a 403 %s as a missing file",
    async (reason) => {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue(driveError(403, reason)));

      const error = await uploadDriveFile("file-1", new Blob(), "token-abc").catch(
        (e: unknown) => e,
      );

      expect(error).not.toBeInstanceOf(DriveFileNotFoundError);
      expect(String(error)).toContain("Google Drive upload failed");
    },
  );

  it("says that the Drive storage is full", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(driveError(403, "storageQuotaExceeded")));

    const error = await uploadDriveFile("file-1", new Blob(), "token-abc").catch(
      (e: unknown) => e,
    );

    expect(error).not.toBeInstanceOf(DriveFileNotFoundError);
    expect(String(error)).toContain("your Google Drive storage is full");
  });

  it("throws a generic Error on other failures", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500, statusText: "Server Error" }),
    );

    await expect(uploadDriveFile("file-1", new Blob(), "token-abc")).rejects.toThrow(/500/);
  });
});

describe("createDriveFile", () => {
  it("POSTs a multipart body with the name and content, requesting id and modifiedTime back", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      statusText: "OK",
      json: () => Promise.resolve({ id: "file-2", modifiedTime: "2026-07-29T00:00:00.000Z" }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const blob = new Blob(["contents"]);

    const result = await createDriveFile("plan.sh3d", blob, "token-abc");

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id%2CmodifiedTime",
    );
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({ Authorization: "Bearer token-abc" });
    expect((init.headers as Record<string, string>)["Content-Type"]).toMatch(
      /^multipart\/related; boundary=/,
    );
    const body = init.body as Blob;
    const bodyText = await body.text();
    expect(bodyText).toContain('{"name":"plan.sh3d"}');
    expect(bodyText).toContain("contents");
    expect(result).toEqual({ id: "file-2", modifiedTime: "2026-07-29T00:00:00.000Z" });
  });

  it("throws on a failed create request", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 403, statusText: "Forbidden" }),
    );

    await expect(createDriveFile("plan.sh3d", new Blob(), "token-abc")).rejects.toThrow(/403/);
  });
});
