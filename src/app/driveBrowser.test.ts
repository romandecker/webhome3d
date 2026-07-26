import { afterEach, describe, expect, it, vi } from "vitest";
import { searchDriveFiles } from "./driveBrowser.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

function calledUrl(fetchMock: ReturnType<typeof vi.fn>): URL {
  const call = fetchMock.mock.calls[0];
  if (!call) throw new Error("fetch was not called");
  return new URL(call[0] as string);
}

describe("searchDriveFiles", () => {
  it("queries for .sh3d files and returns the results", async () => {
    const files = [{ id: "1", name: "House.sh3d" }];
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ files }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await searchDriveFiles("token-abc", "");

    expect(result).toEqual(files);
    const url = calledUrl(fetchMock);
    expect(url.searchParams.get("q")).toBe("trashed = false and name contains '.sh3d'");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(String),
      { headers: { Authorization: "Bearer token-abc" } },
    );
  });

  it("adds a name clause for a non-empty search term", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ files: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await searchDriveFiles("token-abc", "house");

    const url = calledUrl(fetchMock);
    expect(url.searchParams.get("q")).toBe(
      "trashed = false and name contains '.sh3d' and name contains 'house'",
    );
  });

  it("escapes single quotes in the search term", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve({ files: [] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await searchDriveFiles("token-abc", "o'brien");

    const url = calledUrl(fetchMock);
    expect(url.searchParams.get("q")).toContain("name contains 'o\\'brien'");
  });

  it("returns an empty array when the response has no files field", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({}) }),
    );

    const result = await searchDriveFiles("token-abc", "");

    expect(result).toEqual([]);
  });

  it("throws on a failed response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500, statusText: "Server Error" }),
    );

    await expect(searchDriveFiles("token-abc", "")).rejects.toThrow(/500/);
  });
});
