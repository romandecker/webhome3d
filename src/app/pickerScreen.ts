import { BUILD_INFO, formatBuildInfo } from "./buildInfo.ts";
import { isGoogleDriveConfigured } from "./googleDriveConfig.ts";
import {
  getAccessToken,
  getCachedAccessToken,
  preloadGoogleIdentityServices,
} from "./driveAuth.ts";
import { searchDriveFiles, type DriveSearchResult } from "./driveBrowser.ts";
import { DriveFileNotFoundError } from "./driveDownload.ts";
import {
  downloadPlan,
  forgetRecentPlan,
  rememberPlan,
  toPlanFile,
  touchRecentPlan,
} from "./drivePlans.ts";
import { checkFreshness, type Freshness } from "./freshness.ts";
import type { DriveProvenance, FileSelectedDetail } from "./driveProvenance.ts";
import { getCachedFile } from "./fileCache.ts";
import { REMOVE_ICON } from "./icons.ts";
import { loadRecentFiles, type RecentFile } from "./recentFiles.ts";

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
        /* "safe" keeps the top reachable when a long list does not fit. */
        .picker {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: safe center;
          gap: 1rem;
          height: 100%;
          overflow-y: auto;
          box-sizing: border-box;
          padding: max(1rem, env(safe-area-inset-top, 0px)) 1rem
            calc(2rem + env(safe-area-inset-bottom, 0px));
          touch-action: pan-y;
        }
        .picker h1 {
          margin: 0 0 0.5rem;
          font-size: clamp(34px, 10vw, 48px);
          line-height: 1.05;
          font-weight: 700;
        }
        .picker__button {
          width: min(100%, 20rem);
          min-height: 52px;
          flex: none;
        }
        label.picker__button.ui-button--primary {
          background: var(--green);
        }
        .picker__status {
          font-size: 0.9rem;
          text-align: center;
          max-width: 24rem;
        }
        p.picker__status {
          box-sizing: border-box;
          width: 100%;
          margin: 0;
          padding: 10px 14px;
          border-radius: var(--radius-s);
          background: var(--raised);
          box-shadow: var(--shadow);
          overflow-wrap: anywhere;
        }
        .picker__status.is-error {
          color: var(--danger);
          font-weight: 600;
        }
        li.picker__status {
          color: var(--soft);
        }
        .picker__recent {
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
          max-width: 24rem;
          width: 100%;
        }
        .picker__recent:empty {
          display: none;
        }
        .picker__recent-label {
          margin: 0;
          padding: 0 4px;
          font-size: 0.9rem;
          font-weight: 600;
          color: var(--soft);
        }
        .picker__item-list {
          list-style: none;
          margin: 0;
          padding: 0;
          width: 100%;
          display: flex;
          flex-direction: column;
          gap: 0.5rem;
        }
        .picker__item {
          width: 100%;
          min-height: 52px;
          justify-content: flex-start;
          padding: 8px 14px;
          border-radius: var(--radius);
          background: var(--field);
          box-shadow: var(--shadow);
          text-align: left;
          overflow-wrap: anywhere;
        }
        .picker__row {
          display: flex;
          align-items: center;
          gap: 0.25rem;
        }
        .picker__row .picker__item {
          flex: 1;
          min-width: 0;
        }
        .picker__remove {
          flex: none;
          width: 44px;
          padding: 0;
          color: var(--soft);
        }
        .picker__home {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.75rem;
          width: 100%;
        }
        .picker__drive-panel {
          display: flex;
          flex-direction: column;
          gap: 0.75rem;
          max-width: 24rem;
          width: 100%;
        }
        .picker__back {
          align-self: flex-start;
          padding: 0 10px 0 4px;
          color: var(--soft);
        }
        .picker__drive-search {
          width: 100%;
        }
        .picker__legal {
          display: flex;
          flex-wrap: wrap;
          justify-content: center;
          gap: 0 1rem;
          font-size: 0.85rem;
        }
        .picker__legal a {
          padding: 0.75rem 0.25rem;
          color: var(--soft);
        }
        .picker__build-info {
          position: fixed;
          right: max(0.4rem, env(safe-area-inset-right, 0px));
          bottom: max(0.3rem, env(safe-area-inset-bottom, 0px));
          margin: 0;
          font-size: 0.65rem;
          color: var(--soft);
          pointer-events: none;
        }
      </style>
      <div class="picker">
        <h1>webhome3d</h1>
        <div class="picker__home">
          <div class="picker__recent"></div>
          <label class="picker__button ui-button ui-button--primary">
            Choose a .sh3d file
            <input type="file" accept=".sh3d" class="ui-visually-hidden" />
          </label>
          <button type="button" class="picker__button picker__drive-button ui-button ui-button--outline">
            Open from Google Drive
          </button>
        </div>
        <div class="picker__drive-panel" hidden>
          <button type="button" class="picker__back ui-button">‹ Back</button>
          <input
            type="search"
            class="picker__drive-search ui-field"
            placeholder="Search .sh3d files…"
          />
          <ul class="picker__item-list picker__drive-results"></ul>
        </div>
        <p class="picker__status" hidden></p>
        <nav class="picker__legal" aria-label="Legal">
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/licenses">Licences and source</a>
        </nav>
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
    } else if (this.#recentFiles.length > 0) {
      preloadGoogleIdentityServices();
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
      this.#setStatus(`Couldn't connect to Google Drive: ${message}`, true);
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
      // Typing is not a tap, so it must not open a sign-in popup.
      const accessToken = getCachedAccessToken();
      if (!accessToken) {
        throw new Error('the sign-in expired. Tap "Back", then "Open from Google Drive".');
      }
      const results = await searchDriveFiles(accessToken, searchTerm);
      if (requestId !== this.#searchRequestId) return; // superseded by a newer search
      this.#renderDriveResults(results);
    } catch (error) {
      if (requestId !== this.#searchRequestId) return;
      const message = error instanceof Error ? error.message : String(error);
      this.#setStatus(`Drive search failed: ${message}`, true);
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
          `<li><button type="button" class="picker__item ui-button" data-id="${escapeHtml(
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
          .map((file) => {
            const name = escapeHtml(file.name);
            const id = escapeHtml(file.id);
            const label = `Remove &quot;${name}&quot; from Recent`;
            return `<li class="picker__row">
              <button type="button" class="picker__item ui-button" data-id="${id}">${name}</button>
              <button type="button" class="picker__remove ui-button" data-id="${id}"
                aria-label="${label}" title="${label}">${REMOVE_ICON}</button>
            </li>`;
          })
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
    this.#recentListEl
      .querySelectorAll<HTMLButtonElement>(".picker__remove")
      .forEach((button, index) => {
        button.addEventListener("click", () => {
          this.#removeRecentFile(button.dataset["id"], index);
        });
      });
  }

  /** Only on this device: the file stays in Google Drive. */
  #removeRecentFile(id: string | undefined, index: number): void {
    const file = this.#recentFiles.find((entry) => entry.id === id);
    if (!file) return;
    this.#recentFiles = forgetRecentPlan(file.id);
    this.#renderRecentFiles();
    this.#setStatus(`"${file.name}" was removed from Recent. It is still in Google Drive.`);
    const buttons = this.#recentListEl.querySelectorAll<HTMLButtonElement>(".picker__remove");
    const next = buttons[Math.min(index, buttons.length - 1)];
    (next ?? this.#require<HTMLInputElement>("input[type=file]")).focus();
  }

  /**
   * A cached copy opens at once, and Drive is compared in the background
   * (docs/adr/0015). Without one, the file is downloaded.
   */
  async #openDriveFile(id: string, name: string): Promise<void> {
    this.#setStatus(`Opening "${name}"…`);
    // Before any await: a sign-in popup needs the user's tap (see driveAuth.ts).
    const tokenRequest = getAccessToken();
    tokenRequest.catch(() => {}); // Handled where it is awaited.
    const cached = await getCachedFile(id);

    if (cached?.modifiedTime !== undefined) {
      const provenance = { id, name: cached.name, modifiedTime: cached.modifiedTime };
      touchRecentPlan(id, cached.name);
      this.#setStatus(null);
      this.#emitFileSelected(
        toPlanFile(cached.blob, cached.name),
        provenance,
        checkFreshness(provenance, tokenRequest),
      );
      return;
    }

    try {
      const { blob, metadata } = await downloadPlan(id, await tokenRequest);
      const file = toPlanFile(blob, metadata.name);
      rememberPlan(metadata, blob);
      this.#recentFiles = loadRecentFiles();
      this.#setStatus(null);
      this.#emitFileSelected(file, metadata);
    } catch (error) {
      if (error instanceof DriveFileNotFoundError) {
        this.#recentFiles = forgetRecentPlan(id);
        this.#renderRecentFiles();
        this.#setStatus(`"${name}" is no longer available and was removed from Recent.`, true);
        return;
      }

      // An entry from an older build has no `modifiedTime`. Offline, it still
      // opens, but without Drive provenance: there is no accurate Save
      // baseline for it (see docs/adr/0012). Other failures, e.g. a cancelled
      // sign-in, surface below.
      if (cached && isLikelyOffline(error)) {
        const file = toPlanFile(cached.blob, cached.name);
        this.#setStatus(
          `Opened "${cached.name}" from an offline copy — this may not be the latest version.`,
        );
        this.#emitFileSelected(file, null);
        return;
      }

      const message = error instanceof Error ? error.message : String(error);
      this.#setStatus(`Couldn't open "${name}": ${message}`, true);
      console.error(error);
    }
  }

  #emitFileSelected(
    file: File,
    driveProvenance: DriveProvenance | null,
    freshness?: Promise<Freshness>,
  ): void {
    this.dispatchEvent(
      new CustomEvent<FileSelectedDetail>("file-selected", {
        detail: { file, driveProvenance, ...(freshness && { freshness }) },
        bubbles: true,
      }),
    );
  }

  #setStatus(message: string | null, isError = false): void {
    this.#statusEl.classList.toggle("is-error", isError);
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
