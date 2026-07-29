import { BUILD_INFO, formatBuildInfo } from "./buildInfo.ts";
import { isGoogleDriveConfigured } from "./googleDriveConfig.ts";
import { getAccessToken } from "./driveAuth.ts";
import { searchDriveFiles, type DriveSearchResult } from "./driveBrowser.ts";
import { DriveFileNotFoundError, downloadDriveFile } from "./driveDownload.ts";
import { getDriveFileMetadata } from "./driveMetadata.ts";
import type { DriveProvenance, FileSelectedDetail } from "./driveProvenance.ts";
import { cacheOpenedFile, getCachedFile, pruneFileCache } from "./fileCache.ts";
import {
  loadRecentFiles,
  saveRecentFiles,
  withRecentFile,
  withoutRecentFile,
  type RecentFile,
} from "./recentFiles.ts";

/** Debounces search-as-you-type so every keystroke doesn't hit the Drive API. */
const SEARCH_DEBOUNCE_MS = 300;

/**
 * Local-file input (interim first source, see docs/adr/0006) plus Google
 * Drive as an additive second source (see docs/adr/0009): a "Recent" list of
 * previously opened Drive files, and an "Open from Google Drive" button
 * backed by a hand-rolled search panel that calls the Drive REST API
 * directly (see driveBrowser.ts) — not the Google Picker (neither the
 * `@googleworkspace/drive-picker-element` web component nor a hand-rolled
 * classic-API version rendered anything but a blank dialog; see
 * docs/adr/0009 for the full history). Recent-files support is Drive-only —
 * a local `File` handle can't be silently re-opened without a fresh user
 * gesture anyway.
 *
 * The home view (Recent + the two entry-point buttons) and the Drive search
 * panel are mutually exclusive — opening one hides the other — rather than
 * stacking both on screen at once, per the "collapse to one source at a
 * time" cleanup in docs/adr/0009.
 */
export class FilePickerScreen extends HTMLElement {
  #homeEl!: HTMLElement;
  #recentListEl!: HTMLElement;
  #statusEl!: HTMLElement;
  #drivePanelEl!: HTMLElement;
  #driveSearchInput!: HTMLInputElement;
  #driveResultsEl!: HTMLElement;
  #recentFiles: RecentFile[] = loadRecentFiles();
  #searchDebounceHandle: ReturnType<typeof setTimeout> | null = null;
  #searchRequestId = 0;

  connectedCallback(): void {
    this.innerHTML = `
      <style>
        [hidden] {
          display: none !important;
        }
        .picker {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 1rem;
          height: 100%;
          padding: 1rem;
          box-sizing: border-box;
        }
        .picker__button {
          padding: 0.75rem 1.5rem;
          font-size: 1rem;
          border: 1px solid #ccc;
          border-radius: 0.5rem;
          background: #fff;
        }
        .picker__button:disabled {
          opacity: 0.5;
        }
        .picker__status {
          font-size: 0.85rem;
          color: #555;
          text-align: center;
          max-width: 24rem;
        }
        .picker__recent {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.5rem;
          max-width: 24rem;
          width: 100%;
        }
        .picker__recent-label {
          font-size: 0.85rem;
          color: #555;
          margin: 0;
        }
        .picker__item-list {
          list-style: none;
          margin: 0;
          padding: 0;
          width: 100%;
          display: flex;
          flex-direction: column;
          gap: 0.4rem;
        }
        .picker__item {
          width: 100%;
          text-align: left;
          padding: 0.5rem 0.75rem;
          font-size: 0.95rem;
          border: 1px solid #ddd;
          border-radius: 0.4rem;
          background: #fafafa;
        }
        .picker__home {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 1rem;
          width: 100%;
        }
        .picker__drive-panel {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
          max-width: 24rem;
          width: 100%;
        }
        .picker__back {
          align-self: flex-start;
          padding: 0.25rem 0;
          font-size: 0.9rem;
          border: none;
          background: none;
          color: #555;
        }
        .picker__drive-search {
          width: 100%;
          padding: 0.5rem 0.75rem;
          font-size: 0.95rem;
          border: 1px solid #ccc;
          border-radius: 0.4rem;
          box-sizing: border-box;
        }
        .picker__build-info {
          position: fixed;
          right: 0.4rem;
          bottom: 0.3rem;
          margin: 0;
          font-size: 0.65rem;
          color: #bbb;
          pointer-events: none;
        }
      </style>
      <div class="picker">
        <h1>webhome3d</h1>
        <div class="picker__home">
          <div class="picker__recent"></div>
          <label class="picker__button">
            Choose a .sh3d file
            <input type="file" accept=".sh3d" hidden />
          </label>
          <button type="button" class="picker__button picker__drive-button">
            Open from Google Drive
          </button>
        </div>
        <div class="picker__drive-panel" hidden>
          <button type="button" class="picker__back">‹ Back</button>
          <input
            type="search"
            class="picker__drive-search"
            placeholder="Search .sh3d files…"
          />
          <ul class="picker__item-list picker__drive-results"></ul>
        </div>
        <p class="picker__status" hidden></p>
      </div>
      <p class="picker__build-info">${escapeHtml(formatBuildInfo(BUILD_INFO))}</p>
    `;

    this.#homeEl = this.#require(".picker__home");
    this.#recentListEl = this.#require(".picker__recent");
    this.#statusEl = this.#require(".picker__status");
    this.#drivePanelEl = this.#require(".picker__drive-panel");
    this.#driveSearchInput = this.#require<HTMLInputElement>(".picker__drive-search");
    this.#driveResultsEl = this.#require(".picker__drive-results");
    this.#renderRecentFiles();

    const input = this.#require<HTMLInputElement>("input[type=file]");
    input.addEventListener("change", () => {
      const file = input.files?.[0];
      if (!file) return;
      this.#emitFileSelected(file, null);
    });

    const driveButton = this.#require<HTMLButtonElement>(".picker__drive-button");

    if (!isGoogleDriveConfigured()) {
      driveButton.disabled = true;
      driveButton.title =
        "Set GOOGLE_DRIVE_CLIENT_ID in src/app/googleDriveConfig.ts first";
    }

    driveButton.addEventListener("click", () => {
      void this.#openDrivePanel();
    });

    const backButton = this.#require<HTMLButtonElement>(".picker__back");
    backButton.addEventListener("click", () => {
      this.#closeDrivePanel();
    });

    this.#driveSearchInput.addEventListener("input", () => {
      if (this.#searchDebounceHandle !== null) clearTimeout(this.#searchDebounceHandle);
      this.#searchDebounceHandle = setTimeout(() => {
        void this.#runDriveSearch(this.#driveSearchInput.value);
      }, SEARCH_DEBOUNCE_MS);
    });
  }

  async #openDrivePanel(): Promise<void> {
    try {
      await getAccessToken();
      this.#homeEl.hidden = true;
      this.#drivePanelEl.hidden = false;
      this.#setStatus(null);
      this.#driveSearchInput.value = "";
      this.#driveSearchInput.focus();
      await this.#runDriveSearch("");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.#setStatus(`Couldn't connect to Google Drive: ${message}`);
      console.error(error);
    }
  }

  #closeDrivePanel(): void {
    this.#drivePanelEl.hidden = true;
    this.#homeEl.hidden = false;
    this.#setStatus(null);
  }

  async #runDriveSearch(searchTerm: string): Promise<void> {
    const requestId = ++this.#searchRequestId;
    try {
      const accessToken = await getAccessToken();
      const results = await searchDriveFiles(accessToken, searchTerm);
      if (requestId !== this.#searchRequestId) return; // superseded by a newer search
      this.#renderDriveResults(results);
    } catch (error) {
      if (requestId !== this.#searchRequestId) return;
      const message = error instanceof Error ? error.message : String(error);
      this.#setStatus(`Drive search failed: ${message}`);
      console.error(error);
    }
  }

  #renderDriveResults(results: DriveSearchResult[]): void {
    if (results.length === 0) {
      this.#driveResultsEl.innerHTML = `<li class="picker__status">No matching files</li>`;
      return;
    }
    this.#driveResultsEl.innerHTML = results
      .map(
        (file) =>
          `<li><button type="button" class="picker__item" data-id="${escapeHtml(
            file.id,
          )}">${escapeHtml(file.name)}</button></li>`,
      )
      .join("");
    this.#driveResultsEl
      .querySelectorAll<HTMLButtonElement>(".picker__item")
      .forEach((button) => {
        button.addEventListener("click", () => {
          const id = button.dataset["id"];
          const name = button.textContent ?? "";
          if (!id) return;
          this.#closeDrivePanel();
          void this.#openDriveFile(id, name);
        });
      });
  }

  #renderRecentFiles(): void {
    if (this.#recentFiles.length === 0) {
      this.#recentListEl.innerHTML = "";
      return;
    }
    this.#recentListEl.innerHTML = `
      <p class="picker__recent-label">Recent</p>
      <ul class="picker__item-list">
        ${this.#recentFiles
          .map(
            (file) =>
              `<li><button type="button" class="picker__item" data-id="${escapeHtml(
                file.id,
              )}">${escapeHtml(file.name)}</button></li>`,
          )
          .join("")}
      </ul>
    `;
    this.#recentListEl
      .querySelectorAll<HTMLButtonElement>(".picker__item")
      .forEach((button) => {
        button.addEventListener("click", () => {
          const id = button.dataset["id"];
          const file = this.#recentFiles.find((entry) => entry.id === id);
          if (file) void this.#openDriveFile(file.id, file.name);
        });
      });
  }

  async #openDriveFile(id: string, name: string): Promise<void> {
    this.#setStatus(`Opening "${name}"…`);
    try {
      const accessToken = await getAccessToken();
      const [blob, metadata] = await Promise.all([
        downloadDriveFile(id, accessToken),
        getDriveFileMetadata(id, accessToken),
      ]);
      const file = toFile(blob, metadata.name);
      this.#recentFiles = withRecentFile(this.#recentFiles, {
        id,
        name: metadata.name,
        lastOpened: Date.now(),
      });
      saveRecentFiles(this.#recentFiles);
      void pruneFileCache(this.#recentFiles.map((recentFile) => recentFile.id));
      void cacheOpenedFile(id, { blob, name: metadata.name });
      this.#setStatus(null);
      this.#emitFileSelected(file, metadata);
    } catch (error) {
      if (error instanceof DriveFileNotFoundError) {
        this.#recentFiles = withoutRecentFile(this.#recentFiles, id);
        saveRecentFiles(this.#recentFiles);
        this.#renderRecentFiles();
        this.#setStatus(`"${name}" is no longer available and was removed from Recent.`);
        return;
      }

      // A network failure (offline, the common case, or a request that
      // never reached Drive at all) falls back to whatever this file's last
      // successful open cached. Anything else — an auth failure, a
      // cancelled sign-in — surfaces normally below instead of silently
      // serving a stale copy while online. No Drive provenance for the
      // resulting File: without a fresh `modifiedTime` there's no accurate
      // Save baseline (see ADR-0012), and per the PWA shell scope (issue #8)
      // offline editing isn't required — this plan just becomes viewable,
      // same as a locally opened one.
      const cached = isLikelyOffline(error) ? await getCachedFile(id) : null;
      if (cached) {
        const file = toFile(cached.blob, cached.name);
        this.#setStatus(
          `Opened "${cached.name}" from an offline copy — this may not be the latest version.`,
        );
        this.#emitFileSelected(file, null);
        return;
      }

      const message = error instanceof Error ? error.message : String(error);
      this.#setStatus(`Couldn't open "${name}": ${message}`);
      console.error(error);
    }
  }

  #emitFileSelected(file: File, driveProvenance: DriveProvenance | null): void {
    this.dispatchEvent(
      new CustomEvent<FileSelectedDetail>("file-selected", {
        detail: { file, driveProvenance },
        bubbles: true,
      }),
    );
  }

  #setStatus(message: string | null): void {
    this.#statusEl.textContent = message ?? "";
    this.#statusEl.hidden = message === null;
  }

  #require<T extends Element>(selector: string): T {
    const el = this.querySelector<T>(selector);
    if (!el) throw new Error(`FilePickerScreen: missing ${selector}`);
    return el;
  }
}

customElements.define("file-picker-screen", FilePickerScreen);

/**
 * `fetch` (and the GIS script load `getAccessToken` falls back to) throws a
 * plain `TypeError` when a request never reaches the network — the signal
 * this repo has for "we're offline" without a dedicated offline event.
 * `navigator.onLine` is checked too since a fully offline browser sometimes
 * fails the GIS script load with a different Error subtype. Anything else
 * (a 401, a cancelled sign-in) is a real failure the offline-cache fallback
 * must not paper over.
 */
function isLikelyOffline(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  return error instanceof TypeError;
}

function toFile(blob: Blob, name: string): File {
  return new File([blob], name, { type: blob.type || "application/octet-stream" });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

declare global {
  interface HTMLElementTagNameMap {
    "file-picker-screen": FilePickerScreen;
  }
}
