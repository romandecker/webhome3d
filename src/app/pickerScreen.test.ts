import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSelectedDetail } from "./driveProvenance.ts";

vi.mock("./googleDriveConfig.ts", () => ({
  isGoogleDriveConfigured: () => true,
}));

vi.mock("./driveAuth.ts", () => ({
  getAccessToken: vi.fn().mockResolvedValue("token-abc"),
  getCachedAccessToken: vi.fn().mockReturnValue("token-abc"),
  preloadGoogleIdentityServices: vi.fn(),
}));

vi.mock("./driveBrowser.ts", () => ({
  searchDriveFiles: vi.fn().mockResolvedValue([]),
}));

vi.mock("./driveDownload.ts", async () => {
  const actual =
    await vi.importActual<typeof import("./driveDownload.ts")>("./driveDownload.ts");
  return { ...actual, downloadDriveFile: vi.fn() };
});

vi.mock("./driveMetadata.ts", () => ({
  getDriveFileMetadata: vi.fn(),
}));

vi.mock("./fileCache.ts", () => ({
  cacheOpenedFile: vi.fn().mockResolvedValue(undefined),
  getCachedFile: vi.fn().mockResolvedValue(null),
  pruneFileCache: vi.fn().mockResolvedValue(undefined),
}));

import { getAccessToken, getCachedAccessToken } from "./driveAuth.ts";
import { searchDriveFiles } from "./driveBrowser.ts";
import { downloadDriveFile } from "./driveDownload.ts";
import { getDriveFileMetadata } from "./driveMetadata.ts";
import { cacheOpenedFile, getCachedFile, pruneFileCache } from "./fileCache.ts";
import "./pickerScreen.ts";

function mount(): HTMLElement {
  const el = document.createElement("file-picker-screen");
  document.body.appendChild(el);
  return el;
}

function waitForFileSelected(el: HTMLElement): Promise<FileSelectedDetail> {
  return new Promise((resolve) => {
    el.addEventListener(
      "file-selected",
      (event) => resolve((event as CustomEvent<FileSelectedDetail>).detail),
      { once: true },
    );
  });
}

describe("FilePickerScreen provenance", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.clearAllMocks();
  });

  it("does not sign in from the search field after the sign-in expired", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getCachedAccessToken).mockReturnValueOnce(null);

    const el = mount();
    el.querySelector<HTMLButtonElement>(".picker__drive-button")!.click();
    await vi.waitFor(() =>
      expect(el.querySelector(".picker__status")?.textContent).toContain("sign-in expired"),
    );

    expect(getAccessToken).toHaveBeenCalledTimes(1); // The tap only.
    expect(searchDriveFiles).not.toHaveBeenCalled();
  });

  it("emits no Drive provenance for a locally chosen file", async () => {
    const el = mount();
    const input = el.querySelector<HTMLInputElement>("input[type=file]");
    if (!input) throw new Error("missing file input");
    const file = new File(["contents"], "local.sh3d");
    Object.defineProperty(input, "files", { value: [file], configurable: true });

    const selected = waitForFileSelected(el);
    input.dispatchEvent(new Event("change"));
    const detail = await selected;

    expect(detail.file).toBe(file);
    expect(detail.driveProvenance).toBeNull();
  });

  it("emits Drive provenance fetched from file metadata when opening a search result", async () => {
    vi.mocked(searchDriveFiles).mockResolvedValue([{ id: "abc", name: "House.sh3d" }]);
    vi.mocked(downloadDriveFile).mockResolvedValue(new Blob(["zip"]));
    vi.mocked(getDriveFileMetadata).mockResolvedValue({
      id: "abc",
      name: "House.sh3d",
      modifiedTime: "2026-01-01T00:00:00.000Z",
    });

    const el = mount();
    const driveButton = el.querySelector<HTMLButtonElement>(".picker__drive-button");
    if (!driveButton) throw new Error("missing drive button");
    driveButton.click();

    const resultButton = await vi.waitFor(() => {
      const button = el.querySelector<HTMLButtonElement>(".picker__drive-results .picker__item");
      if (!button) throw new Error("no search results rendered yet");
      return button;
    });

    const selected = waitForFileSelected(el);
    resultButton.click();
    const detail = await selected;

    expect(detail.driveProvenance).toEqual({
      id: "abc",
      name: "House.sh3d",
      modifiedTime: "2026-01-01T00:00:00.000Z",
    });
  });

  it("emits Drive provenance fetched from file metadata when reopening a Recent file", async () => {
    localStorage.setItem(
      "webhome3d.recentFiles.v1",
      JSON.stringify([{ id: "r1", name: "Old.sh3d", lastOpened: 1 }]),
    );
    vi.mocked(downloadDriveFile).mockResolvedValue(new Blob(["zip"]));
    vi.mocked(getDriveFileMetadata).mockResolvedValue({
      id: "r1",
      name: "Old.sh3d",
      modifiedTime: "2026-02-02T00:00:00.000Z",
    });

    const el = mount();
    const recentButton = el.querySelector<HTMLButtonElement>(".picker__recent .picker__item");
    if (!recentButton) throw new Error("missing recent-file entry");

    const selected = waitForFileSelected(el);
    recentButton.click();
    const detail = await selected;

    expect(detail.driveProvenance).toEqual({
      id: "r1",
      name: "Old.sh3d",
      modifiedTime: "2026-02-02T00:00:00.000Z",
    });
  });

  it("caches a successfully downloaded Drive file for offline reuse", async () => {
    vi.mocked(searchDriveFiles).mockResolvedValue([{ id: "abc", name: "House.sh3d" }]);
    const blob = new Blob(["zip"]);
    vi.mocked(downloadDriveFile).mockResolvedValue(blob);
    vi.mocked(getDriveFileMetadata).mockResolvedValue({
      id: "abc",
      name: "House.sh3d",
      modifiedTime: "2026-01-01T00:00:00.000Z",
    });

    const el = mount();
    const driveButton = el.querySelector<HTMLButtonElement>(".picker__drive-button");
    if (!driveButton) throw new Error("missing drive button");
    driveButton.click();

    const resultButton = await vi.waitFor(() => {
      const button = el.querySelector<HTMLButtonElement>(".picker__drive-results .picker__item");
      if (!button) throw new Error("no search results rendered yet");
      return button;
    });

    const selected = waitForFileSelected(el);
    resultButton.click();
    await selected;

    expect(cacheOpenedFile).toHaveBeenCalledWith("abc", {
      blob,
      name: "House.sh3d",
      modifiedTime: "2026-01-01T00:00:00.000Z",
    });
  });

  it("falls back to an offline-cached copy when reopening a Recent file fails", async () => {
    localStorage.setItem(
      "webhome3d.recentFiles.v1",
      JSON.stringify([{ id: "r1", name: "Old.sh3d", lastOpened: 1 }]),
    );
    vi.mocked(downloadDriveFile).mockRejectedValue(new TypeError("Failed to fetch"));
    vi.mocked(getDriveFileMetadata).mockRejectedValue(new TypeError("Failed to fetch"));
    const cachedBlob = new Blob(["cached zip"]);
    vi.mocked(getCachedFile).mockResolvedValue({ blob: cachedBlob, name: "Old.sh3d" });

    const el = mount();
    const recentButton = el.querySelector<HTMLButtonElement>(".picker__recent .picker__item");
    if (!recentButton) throw new Error("missing recent-file entry");

    const selected = waitForFileSelected(el);
    recentButton.click();
    const detail = await selected;

    expect(detail.file.name).toBe("Old.sh3d");
    expect(await detail.file.text()).toBe("cached zip");
    expect(detail.driveProvenance).toBeNull();
  });

  it("does not fall back to the cache for a non-network failure, e.g. an auth error", async () => {
    localStorage.setItem(
      "webhome3d.recentFiles.v1",
      JSON.stringify([{ id: "r1", name: "Old.sh3d", lastOpened: 1 }]),
    );
    vi.mocked(downloadDriveFile).mockRejectedValue(new Error("Drive download failed: 401 Unauthorized"));
    vi.mocked(getDriveFileMetadata).mockRejectedValue(
      new Error("Drive download failed: 401 Unauthorized"),
    );
    vi.mocked(getCachedFile).mockResolvedValue({ blob: new Blob(["cached zip"]), name: "Old.sh3d" });

    const el = mount();
    const recentButton = el.querySelector<HTMLButtonElement>(".picker__recent .picker__item");
    if (!recentButton) throw new Error("missing recent-file entry");
    const onSelected = vi.fn();
    el.addEventListener("file-selected", onSelected);

    recentButton.click();
    const status = await vi.waitFor(() => {
      const el2 = el.querySelector(".picker__status");
      const text = el2?.textContent;
      if (!text || text.startsWith("Opening")) throw new Error("no final status yet");
      return text;
    });

    expect(status).toContain("Couldn't open");
    expect(onSelected).not.toHaveBeenCalled();
  });

  it("surfaces the original error when reopening fails with nothing cached", async () => {
    localStorage.setItem(
      "webhome3d.recentFiles.v1",
      JSON.stringify([{ id: "r1", name: "Old.sh3d", lastOpened: 1 }]),
    );
    vi.mocked(downloadDriveFile).mockRejectedValue(new TypeError("Failed to fetch"));
    vi.mocked(getDriveFileMetadata).mockRejectedValue(new TypeError("Failed to fetch"));
    vi.mocked(getCachedFile).mockResolvedValue(null);

    const el = mount();
    const recentButton = el.querySelector<HTMLButtonElement>(".picker__recent .picker__item");
    if (!recentButton) throw new Error("missing recent-file entry");

    recentButton.click();
    const status = await vi.waitFor(() => {
      const el2 = el.querySelector(".picker__status");
      const text = el2?.textContent;
      if (!text || text.startsWith("Opening")) throw new Error("no final status yet");
      return text;
    });

    expect(status).toContain("Couldn't open");
  });

  it("keeps a Recent entry when the download hits a rate limit", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    localStorage.setItem(
      "webhome3d.recentFiles.v1",
      JSON.stringify([{ id: "r1", name: "Old.sh3d", lastOpened: 1 }]),
    );
    const message = "Google Drive metadata fetch failed: the rate or quota limit was reached.";
    vi.mocked(getDriveFileMetadata).mockRejectedValue(new Error(message));

    const el = mount();
    el.querySelector<HTMLButtonElement>(".picker__recent .picker__item")?.click();

    await vi.waitFor(() => {
      expect(el.querySelector(".picker__status")?.textContent).toContain(message);
    });
    expect(el.querySelector(".picker__recent .picker__item")).not.toBeNull();
    expect(localStorage.getItem("webhome3d.recentFiles.v1")).toContain('"r1"');
  });

  function tapCachedRecent(): Promise<FileSelectedDetail> {
    localStorage.setItem(
      "webhome3d.recentFiles.v1",
      JSON.stringify([{ id: "r1", name: "Old.sh3d", lastOpened: 1, lastView: "3d" }]),
    );
    vi.mocked(getCachedFile).mockResolvedValueOnce({
      blob: new Blob(["cached zip"]),
      name: "Old.sh3d",
      modifiedTime: "2026-03-03T00:00:00.000Z",
    });
    const el = mount();
    const selected = waitForFileSelected(el);
    el.querySelector<HTMLButtonElement>(".picker__recent .picker__item")?.click();
    return selected;
  }

  it("opens a cached Recent plan with the cached modifiedTime and no download", async () => {
    vi.mocked(getDriveFileMetadata).mockResolvedValue({
      id: "r1",
      name: "Old.sh3d",
      modifiedTime: "2026-04-04T00:00:00.000Z",
    });

    const detail = await tapCachedRecent();

    expect(await detail.file.text()).toBe("cached zip");
    expect(detail.driveProvenance?.modifiedTime).toBe("2026-03-03T00:00:00.000Z");
    expect(await detail.freshness).toBe("newer");
    expect(downloadDriveFile).not.toHaveBeenCalled();
    expect(localStorage.getItem("webhome3d.recentFiles.v1")).toContain('"lastView":"3d"');
  });

  it("asks for the token in the tap itself, and does not wait for it", async () => {
    vi.mocked(getAccessToken).mockReturnValueOnce(new Promise<string>(() => {}));

    const selected = tapCachedRecent();
    expect(getAccessToken).toHaveBeenCalled();

    expect((await selected).file.name).toBe("Old.sh3d");
  });
});

describe("FilePickerScreen remove from Recent", () => {
  function storeRecent(...names: string[]): void {
    localStorage.setItem(
      "webhome3d.recentFiles.v1",
      JSON.stringify(names.map((name, i) => ({ id: `id-${i}`, name, lastOpened: 1 }))),
    );
  }

  const removeButtons = (el: HTMLElement) =>
    el.querySelectorAll<HTMLButtonElement>(".picker__recent .picker__remove");

  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.clearAllMocks();
  });

  it("removes the entry and its cached copy, without opening or signing in", () => {
    storeRecent("A.sh3d", "B.sh3d", "C.sh3d");
    const el = mount();
    const opened = vi.fn();
    el.addEventListener("file-selected", opened);

    removeButtons(el)[1]!.click();

    const names = [...el.querySelectorAll(".picker__recent .picker__item")].map(
      (button) => button.textContent,
    );
    expect(names).toEqual(["A.sh3d", "C.sh3d"]);
    expect(localStorage.getItem("webhome3d.recentFiles.v1")).not.toContain("B.sh3d");
    expect(pruneFileCache).toHaveBeenCalledWith(["id-0", "id-2"]);
    expect(el.querySelector(".picker__status")?.textContent).toBe(
      '"B.sh3d" was removed from Recent. It is still in Google Drive.',
    );
    expect(document.activeElement).toBe(removeButtons(el)[1]);
    expect(getAccessToken).not.toHaveBeenCalled();
    expect(getCachedFile).not.toHaveBeenCalled();
    expect(opened).not.toHaveBeenCalled();
  });

  it("removes the heading with the last entry and moves focus to the file input", () => {
    storeRecent("A.sh3d");
    const el = mount();

    removeButtons(el)[0]!.click();

    expect(el.querySelector(".picker__recent")?.textContent).toBe("");
    expect(document.activeElement).toBe(el.querySelector("input[type=file]"));
  });

  it("treats HTML characters in a name as text", () => {
    const name = `<img src=x> "a" & 'b'.sh3d`;
    storeRecent(name);
    const el = mount();

    expect(el.querySelector(".picker__recent img")).toBeNull();
    expect(removeButtons(el)[0]!.getAttribute("aria-label")).toBe(`Remove "${name}" from Recent`);
    expect(removeButtons(el)[0]!.title).toBe(`Remove "${name}" from Recent`);
    removeButtons(el)[0]!.click();
    expect(el.querySelector(".picker__status")?.textContent).toContain(name);
    expect(el.querySelector(".picker__status img")).toBeNull();
  });
});
