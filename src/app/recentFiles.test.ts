import { describe, expect, it } from "vitest";
import {
  loadRecentFiles,
  saveRecentFiles,
  withRecentFile,
  withoutRecentFile,
  type RecentFile,
  withLastView,
} from "./recentFiles.ts";

function fakeStorage(initial: Record<string, string> = {}) {
  const store = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  };
}

describe("withRecentFile", () => {
  it("adds a new file to the front", () => {
    const result = withRecentFile([], { id: "a", name: "a.sh3d", lastOpened: 1 });
    expect(result).toEqual([{ id: "a", name: "a.sh3d", lastOpened: 1 }]);
  });

  it("moves an existing file to the front instead of duplicating it", () => {
    const existing: RecentFile[] = [
      { id: "a", name: "a.sh3d", lastOpened: 1 },
      { id: "b", name: "b.sh3d", lastOpened: 2 },
    ];

    const result = withRecentFile(existing, { id: "a", name: "a.sh3d", lastOpened: 3 });

    expect(result).toEqual([
      { id: "a", name: "a.sh3d", lastOpened: 3 },
      { id: "b", name: "b.sh3d", lastOpened: 2 },
    ]);
  });

  it("caps the list at 10 entries, dropping the oldest", () => {
    const existing: RecentFile[] = Array.from({ length: 10 }, (_, i) => ({
      id: `id-${i}`,
      name: `${i}.sh3d`,
      lastOpened: i,
    }));

    const result = withRecentFile(existing, { id: "new", name: "new.sh3d", lastOpened: 100 });

    expect(result).toHaveLength(10);
    expect(result[0]?.id).toBe("new");
    expect(result.find((file) => file.id === "id-9")).toBeUndefined();
  });
});

describe("withoutRecentFile", () => {
  it("removes the file with the given id", () => {
    const existing: RecentFile[] = [
      { id: "a", name: "a.sh3d", lastOpened: 1 },
      { id: "b", name: "b.sh3d", lastOpened: 2 },
    ];

    expect(withoutRecentFile(existing, "a")).toEqual([
      { id: "b", name: "b.sh3d", lastOpened: 2 },
    ]);
  });
});

describe("loadRecentFiles/saveRecentFiles", () => {
  it("round-trips through storage", () => {
    const storage = fakeStorage();
    const files: RecentFile[] = [{ id: "a", name: "a.sh3d", lastOpened: 1 }];

    saveRecentFiles(files, storage);

    expect(loadRecentFiles(storage)).toEqual(files);
  });

  it("returns an empty list for missing or malformed data", () => {
    expect(loadRecentFiles(fakeStorage())).toEqual([]);
    expect(loadRecentFiles(fakeStorage({ "webhome3d.recentFiles.v1": "not json" }))).toEqual([]);
    expect(loadRecentFiles(fakeStorage({ "webhome3d.recentFiles.v1": "42" }))).toEqual([]);
  });

  it("drops malformed entries from an otherwise-valid array", () => {
    const raw = JSON.stringify([
      { id: "a", name: "a.sh3d", lastOpened: 1 },
      { id: "bad" },
    ]);

    expect(loadRecentFiles(fakeStorage({ "webhome3d.recentFiles.v1": raw }))).toEqual([
      { id: "a", name: "a.sh3d", lastOpened: 1 },
    ]);
  });
});

describe("last view", () => {
  const entry = { id: "a", name: "a.sh3d", lastOpened: 1 };

  it("keeps the last view of a plan when the plan is opened again", () => {
    const files = withLastView([entry], "a", "3d");

    expect(withRecentFile(files, { ...entry, lastOpened: 2 })).toEqual([
      { ...entry, lastOpened: 2, lastView: "3d" },
    ]);
  });

  it("ignores an id that is not in the list", () => {
    expect(withLastView([entry], "b", "3d")).toEqual([entry]);
  });

  it("loads old entries, unknown views, and drops a view that is not a string", () => {
    const raw = JSON.stringify([
      entry,
      { ...entry, id: "b", lastView: "garden" },
      { ...entry, id: "c", lastView: 3 },
    ]);

    expect(loadRecentFiles({ getItem: () => raw })).toEqual([
      entry,
      { ...entry, id: "b", lastView: "garden" },
      { ...entry, id: "c" },
    ]);
  });
});
