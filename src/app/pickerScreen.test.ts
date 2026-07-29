import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FileSelectedDetail } from "./driveProvenance.ts";

vi.mock("./googleDriveConfig.ts", () => ({
  isGoogleDriveConfigured: () => true,
}));

vi.mock("./driveAuth.ts", () => ({
  getAccessToken: vi.fn().mockResolvedValue("token-abc"),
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

import { searchDriveFiles } from "./driveBrowser.ts";
import { downloadDriveFile } from "./driveDownload.ts";
import { getDriveFileMetadata } from "./driveMetadata.ts";
import { cacheOpenedFile, getCachedFile } from "./fileCache.ts";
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

    expect(cacheOpenedFile).toHaveBeenCalledWith("abc", { blob, name: "House.sh3d" });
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

    recentButton.click();
    const status = await vi.waitFor(() => {
      const el2 = el.querySelector(".picker__status");
      const text = el2?.textContent;
      if (!text || text.startsWith("Opening")) throw new Error("no final status yet");
      return text;
    });

    expect(status).toContain("Couldn't open");
    expect(getCachedFile).not.toHaveBeenCalled();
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
});
