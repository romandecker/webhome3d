import { describe, expect, it, vi } from "vitest";
import {
  cacheOpenedFile,
  getCachedFile,
  pruneFileCache,
  type CachedFile,
  type FileCacheStore,
} from "./fileCache.ts";

function fakeStore(initial: Record<string, CachedFile> = {}): FileCacheStore {
  const map = new Map(Object.entries(initial));
  return {
    get: async (id) => map.get(id) ?? null,
    set: async (id, file) => {
      map.set(id, file);
    },
    delete: async (id) => {
      map.delete(id);
    },
    keys: async () => [...map.keys()],
  };
}

describe("cacheOpenedFile/getCachedFile", () => {
  it("round-trips a cached file through the store", async () => {
    const store = fakeStore();
    const file: CachedFile = { blob: new Blob(["contents"]), name: "a.sh3d" };

    await cacheOpenedFile("a", file, store);

    expect(await getCachedFile("a", store)).toEqual(file);
  });

  it("returns null for a file that was never cached", async () => {
    expect(await getCachedFile("missing", fakeStore())).toBeNull();
  });

  it("swallows a write failure instead of throwing", async () => {
    const store: FileCacheStore = {
      get: vi.fn(),
      set: vi.fn().mockRejectedValue(new Error("quota exceeded")),
      delete: vi.fn(),
      keys: vi.fn(),
    };
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(
      cacheOpenedFile("a", { blob: new Blob(), name: "a.sh3d" }, store),
    ).resolves.toBeUndefined();
    expect(consoleError).toHaveBeenCalled();

    consoleError.mockRestore();
  });

  it("swallows a read failure and returns null instead of throwing", async () => {
    const store: FileCacheStore = {
      get: vi.fn().mockRejectedValue(new Error("db unavailable")),
      set: vi.fn(),
      delete: vi.fn(),
      keys: vi.fn(),
    };
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(await getCachedFile("a", store)).toBeNull();
    expect(consoleError).toHaveBeenCalled();

    consoleError.mockRestore();
  });
});

describe("pruneFileCache", () => {
  it("deletes cached entries whose id is no longer in the keep list", async () => {
    const store = fakeStore({
      a: { blob: new Blob(), name: "a.sh3d" },
      b: { blob: new Blob(), name: "b.sh3d" },
      c: { blob: new Blob(), name: "c.sh3d" },
    });

    await pruneFileCache(["a", "c"], store);

    expect(await getCachedFile("a", store)).not.toBeNull();
    expect(await getCachedFile("b", store)).toBeNull();
    expect(await getCachedFile("c", store)).not.toBeNull();
  });

  it("does nothing when every cached id is still kept", async () => {
    const store = fakeStore({ a: { blob: new Blob(), name: "a.sh3d" } });

    await pruneFileCache(["a"], store);

    expect(await getCachedFile("a", store)).not.toBeNull();
  });
});
