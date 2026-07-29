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

import { searchDriveFiles } from "./driveBrowser.ts";
import { downloadDriveFile } from "./driveDownload.ts";
import { getDriveFileMetadata } from "./driveMetadata.ts";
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
});
