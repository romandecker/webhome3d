import type { DriveProvenance, FileSelectedDetail } from "./driveProvenance.ts";
import { getAccessToken } from "./driveAuth.ts";
import { createDriveFile, uploadDriveFile } from "./driveUpload.ts";
import { DriveFileNotFoundError } from "./driveDownload.ts";
import { getDriveFileMetadata } from "./driveMetadata.ts";
import {
  downloadPlan,
  forgetRecentPlan,
  getGardenState,
  getLastView,
  rememberGardenState,
  rememberLastView,
  rememberPlan,
  toPlanFile,
} from "./drivePlans.ts";
import { checkFreshness, type Freshness } from "./freshness.ts";
import type { FreshnessHandlers, FreshnessNotice } from "./freshnessNotice.ts";
import "./freshnessNotice.ts";
import { loadHomeFromUrl } from "../engine/loadHome.ts";
import { writeHomeToBlob } from "../engine/homeSerializer.ts";
import { mountViewer, applyUnit, type MountedViewer } from "../engine/mountViewer.ts";
import { formatTotalFloorArea } from "../engine/dimensions.ts";
import { setBackgroundImageDisplaySettings } from "../engine/backgroundImageOverride.ts";
import { isEditableElementFocused, isRedoShortcut, isUndoShortcut } from "../engine/undoRedo.ts";
import { loadSettings, saveSettings, type AppSettings } from "./settings.ts";
import type { SettingsDialog } from "./settingsDialog.ts";
import "./settingsDialog.ts";
import type { SaveConflictDialog } from "./saveConflictDialog.ts";
import "./saveConflictDialog.ts";
import { SELECTION_STRIP_HEIGHT_PX, type SelectionStrip } from "./selectionStrip.ts";
import "./selectionStrip.ts";
import type { UndoRedoControl } from "./undoRedoControl.ts";
import "./undoRedoControl.ts";
import type { FurnitureInspector } from "./furnitureInspector.ts";
import "./furnitureInspector.ts";
import type { WallInspector } from "./wallInspector.ts";
import "./wallInspector.ts";
import type { RoomInspector } from "./roomInspector.ts";
import "./roomInspector.ts";
import type { MeasurementOverlay } from "./measurementOverlay.ts";
import "./measurementOverlay.ts";
import { BACK_ICON, MEASURE_ICON, RELOAD_ICON, SETTINGS_ICON } from "./icons.ts";
import type { MeasurementBar } from "./measurementBar.ts";
import "./measurementBar.ts";
import {
  PlanController,
  Room,
  Wall,
  type Home,
  type HomeFurnitureController,
  type RoomController,
  type Selectable,
  type WallController,
} from "sweethome3dts/SweetHome3D";
import type { LengthUnitValue } from "sweethome3dts/LengthUnit";
import {
  cancelMeasurement,
  confirmMeasurementPoint,
  DEFAULT_SNAP_THRESHOLD_CM,
  exitMeasurement,
  formatMeasurementFinalDistance,
  formatMeasurementLiveDistance,
  idleMeasurement,
  measureAgain,
  resolveMeasurementPoint,
  startMeasurement,
  toggleSnap,
  updateMeasurementCandidate,
  type MeasurementState,
} from "../engine/measurementModel.ts";
import {
  buildLevelOptions,
  findSelectedLevelIndex,
  isLevelSwitcherVisible,
} from "../engine/levelSwitcherModel.ts";
// Types only. #openGardenView imports the module, so three.js loads on first use.
import type { GardenView, GardenViewState } from "../garden/gardenView.ts";
import { cacheGardenFiles } from "./gardenCache.ts";
import type { GardenDataDialog } from "./gardenDataDialog.ts";
import "./gardenDataDialog.ts";
import { setPropertyUndoably } from "../engine/propertyEdit.ts";

type ViewMode = "2d" | "3d" | "garden";

/**
 * Default view is 2D top-down, toggled to 3D — see docs/adr/0003.
 * Both containers are mounted immediately (mountViewer wires up both views
 * regardless of which is visible); only one is shown at a time via CSS.
 * Garden view (docs/adr/0014) is different: it is built on each visit and
 * disposed on leave.
 */
export class PlanViewerScreen extends HTMLElement {
  #viewerEl!: HTMLElement;
  #barObserver: ResizeObserver | null = null;
  #statusEl!: HTMLElement;
  #scratchIndicatorEl!: HTMLElement;
  #planEl!: HTMLElement;
  #view3DEl!: HTMLElement;
  #toggleButton!: HTMLButtonElement;
  #to3DButton!: HTMLButtonElement;
  #gardenButton!: HTMLButtonElement;
  #gardenEl!: HTMLElement;
  #gardenMessageEl!: HTMLElement;
  #gardenView: GardenView | null = null;
  // Where the visitor was. A new Garden view goes on from there.
  #gardenState: GardenViewState | undefined;
  #gardenDataDialog!: GardenDataDialog;
  #gardenFileInput!: HTMLInputElement;
  // Changes on each open and close, so a late import can tell it is stale.
  #gardenVisit = 0;
  #cameraButton!: HTMLButtonElement;
  #settingsDialog!: SettingsDialog;
  #selectionStrip!: SelectionStrip;
  #undoRedoControl!: UndoRedoControl;
  #furnitureInspector!: FurnitureInspector;
  #wallInspector!: WallInspector;
  #roomInspector!: RoomInspector;
  #measureButton!: HTMLButtonElement;
  #levelSelect!: HTMLSelectElement;
  #measurementOverlay!: MeasurementOverlay;
  #measurementBar!: MeasurementBar;
  #measurementState: MeasurementState = idleMeasurement();
  #measurementRafId: number | null = null;
  #saveButton!: HTMLButtonElement;
  #reloadButton!: HTMLButtonElement;
  #saveErrorEl!: HTMLElement;
  #saveConflictDialog!: SaveConflictDialog;
  #freshnessNotice!: FreshnessNotice;
  #mode: ViewMode = "2d";
  #objectUrl: string | null = null;
  #settings: AppSettings = loadSettings();
  #mounted: MountedViewer | null = null;
  #home: Home | null = null;
  #fileName = "";
  #driveProvenance: DriveProvenance | null = null;
  /** A Save or a reload is in progress. Only one can run at a time. */
  #saving = false;
  #selectedItems: readonly Selectable[] = [];
  #unsubscribeUndoRedo: (() => void) | null = null;
  // navigator.platform is deprecated but still the most direct Mac signal;
  // userAgent is the fallback for browsers that have dropped it.
  #isMac = /Mac|iPhone|iPod|iPad/.test(navigator.platform || navigator.userAgent);
  #handleKeydown = (event: KeyboardEvent): void => {
    if (isEditableElementFocused(document.activeElement)) return;
    // An edit behind an open dialog would change what the dialog is about.
    if (this.querySelector("dialog[open]")) return;
    const undoRedo = this.#mounted?.undoRedo;
    if (!undoRedo) return;

    if (isUndoShortcut(event, this.#isMac)) {
      if (!undoRedo.canUndo()) return;
      event.preventDefault();
      this.#undo();
    } else if (isRedoShortcut(event, this.#isMac)) {
      if (!undoRedo.canRedo()) return;
      event.preventDefault();
      this.#redo();
    }
  };

  connectedCallback(): void {
    this.innerHTML = `
      <style>
        /* White behind the plan and the 3D scene, in dark mode too. */
        .viewer {
          --bar-height: 48px;
          position: relative;
          height: 100%;
          background: #fff;
        }
        .viewer.is-garden {
          background: var(--field);
        }
        .viewer__bar {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          z-index: 10;
          box-sizing: border-box;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 0 4px;
          padding: max(2px, env(safe-area-inset-top, 0px)) max(6px, env(safe-area-inset-right, 0px))
            2px max(6px, env(safe-area-inset-left, 0px));
          border-bottom: 1px solid var(--line);
          background: var(--field);
          box-shadow: var(--shadow);
          font-size: 14px;
        }
        .viewer__status {
          flex: 1 1 10rem;
          padding: 0 6px;
          color: var(--soft);
          font-size: 12px;
          line-height: 1.3;
          white-space: pre-wrap;
        }
        .viewer__status.is-error {
          color: var(--danger);
          font-weight: 600;
        }
        /* Not the buttons of the freshness notice, which hangs in the bar. */
        .viewer__bar > button,
        .viewer__views > button {
          min-width: 40px;
          padding: 0 8px;
        }
        .viewer__back {
          white-space: nowrap;
        }
        .viewer__save {
          border-color: var(--green);
        }
        .viewer__save:disabled {
          border-color: var(--edge);
        }
        /* The view switch. The current view is the green segment. In 2D and
           3D it has no button, so CSS draws it. */
        .viewer__views {
          display: flex;
          align-items: center;
          border-radius: var(--radius);
          background: var(--hover);
        }
        .viewer__views button {
          border-width: 3px;
          border-radius: var(--radius);
          background-clip: padding-box;
        }
        .viewer__views::before,
        .viewer__views::after {
          display: none;
          box-sizing: border-box;
          min-width: 38px;
          height: 38px;
          margin: 3px;
          border-radius: var(--radius-s);
          background: var(--green);
          color: var(--on-green);
          font-weight: 700;
          line-height: 38px;
          text-align: center;
        }
        .viewer:not(.is-garden):has(.viewer__3d.is-hidden) .viewer__views::before {
          content: "2D";
          display: block;
        }
        .viewer:not(.is-garden):has(.viewer__3d:not(.is-hidden)) .viewer__views::after {
          content: "3D";
          display: block;
          order: 1;
        }
        .viewer__garden {
          order: 2;
        }
        /* Edits happen mid-drag. The note floats, so that the bar keeps its
           height and the plan does not move under the finger. */
        .viewer__scratch-indicator {
          position: fixed;
          left: max(12px, env(safe-area-inset-left, 0px));
          bottom: calc(18px + env(safe-area-inset-bottom, 0px));
          max-width: calc(100vw - 132px);
          box-sizing: border-box;
          padding: 6px 12px;
          border: 1px solid var(--line);
          border-radius: var(--radius);
          background: var(--field);
          box-shadow: var(--shadow);
          color: var(--soft);
          font-size: 12px;
          pointer-events: none;
        }
        .viewer:has(.has-selection-strip, .has-measurement-bar) .viewer__scratch-indicator {
          bottom: calc(${SELECTION_STRIP_HEIGHT_PX}px + 18px + env(safe-area-inset-bottom, 0px));
        }
        .viewer:has(.measurement-overlay:not(.is-hidden) .measurement-overlay__controls:not(.is-hidden))
          .viewer__scratch-indicator {
          bottom: calc(84px + env(safe-area-inset-bottom, 0px));
        }
        /* Garden view has its own controls at the bottom. */
        .viewer.is-garden .viewer__scratch-indicator {
          position: static;
          max-width: none;
          box-shadow: none;
        }
        .viewer__scratch-indicator.is-hidden {
          display: none;
        }
        .viewer__camera.is-hidden {
          display: none;
        }
        /* A quiet field with a small chevron, to leave room for the name. */
        .viewer__level {
          appearance: none;
          flex: 0 1 auto;
          min-width: 0;
          max-width: 140px;
          padding: 0 16px 0 8px;
          border-color: transparent;
          background-color: var(--hover);
          background-image:
            linear-gradient(45deg, transparent 50%, var(--soft) 50%),
            linear-gradient(-45deg, transparent 50%, var(--soft) 50%);
          background-position: right 9px center, right 5px center;
          background-size: 4px 4px;
          background-repeat: no-repeat;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          font-size: 14px;
          font-weight: 600;
        }
        .viewer__level.is-hidden {
          display: none;
        }
        .viewer__save.is-hidden,
        .viewer__reload.is-hidden {
          display: none;
        }
        .viewer__save-error {
          padding: 0 6px;
          color: var(--danger);
          font-size: 13px;
          font-weight: 600;
        }
        .viewer__save-error:empty {
          display: none;
        }
        /* A phone has one row, to leave the space to the plan. The status text
           shows only while the plan loads or after an error. After that, it is
           in the settings. */
        @media (max-width: 600px), (max-height: 520px) {
          .viewer__status.is-loaded:not(.is-error),
          .viewer.is-garden:has(.viewer__save:not(.is-hidden)) .viewer__scratch-indicator {
            display: none;
          }
          .viewer__status:not(.is-error) {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
          }
          .viewer__views {
            margin-left: auto;
          }
          /* Save and Reload share one place. With edits, Save also finds out
             about a newer version. */
          .viewer:not(.has-edits) .viewer__save,
          .viewer.has-edits .viewer__reload {
            display: none;
          }
        }
        @media (max-width: 600px) {
          .viewer__bar {
            column-gap: 2px;
          }
          .viewer__bar > button {
            min-width: 36px;
            padding: 0 4px;
          }
          .viewer__back-label {
            display: none;
          }
          .viewer__status {
            flex: 1 1 0;
            min-width: 0;
          }
          .viewer__status.is-error,
          .viewer.is-garden .viewer__scratch-indicator,
          .viewer__save-error {
            order: 1;
            flex-basis: 100%;
          }
          /* The row has no room for a name. The level floats below it. */
          .viewer__level {
            position: absolute;
            top: calc(100% + 8px);
            left: max(8px, env(safe-area-inset-left, 0px));
            max-width: 60vw;
            border-color: var(--line);
            background-color: var(--field);
            box-shadow: var(--shadow);
          }
          .viewer.inspector-open .viewer__level {
            display: none;
          }
          /* The button for the camera needs the room. Measure works in 2D. */
          .viewer:has(.viewer__3d:not(.is-hidden)) .viewer__measure {
            display: none;
          }
        }
        /* Narrow phones: smaller text keeps the bar in one row. */
        @media (max-width: 380px) {
          .viewer__bar {
            font-size: 13px;
          }
          .viewer__views .ui-button {
            padding: 0 3px;
          }
        }
        /* The plan keeps the look it has always had. The engine reads the
           font and colours of this element and draws the plan with them. */
        .viewer__plan,
        .viewer__3d {
          color-scheme: light;
          position: absolute;
          top: var(--bar-height);
          left: 0;
          width: 100%;
          height: calc(100% - var(--bar-height));
        }
        .viewer__plan {
          color: #000;
          font: normal 16px system-ui, sans-serif;
        }
        .viewer__to3d,
        .viewer__garden-view {
          display: none;
        }
        .viewer__garden-view {
          position: absolute;
          /* The toolbar wraps on a phone. The controls of Garden view must
             not lie below it. */
          top: var(--bar-height);
          left: 0;
          width: 100%;
          height: calc(100% - var(--bar-height));
          overflow: hidden;
        }
        .viewer__garden-message {
          position: absolute;
          top: 40%;
          left: 0;
          right: 0;
          z-index: 1;
          text-align: center;
          text-shadow: 0 0 4px var(--field), 0 0 8px var(--field);
          pointer-events: none;
        }
        .viewer.is-garden .viewer__garden-view {
          display: block;
        }
        .viewer.is-garden .viewer__to3d {
          display: inline-flex;
        }
        .viewer.is-garden .viewer__measure,
        .viewer.is-garden .viewer__level,
        .viewer.is-garden selection-strip,
        .viewer.is-garden undo-redo-control {
          display: none;
        }
        .viewer__plan {
          background-color: #fff;
        }
        .viewer__3d {
          /* Matches the vendor engine's own embeddings (e.g.
             vendor/sweethome3dts/test/display3DView.html): without this the
             browser intercepts touch drag/pinch as a page scroll/zoom before
             HomeComponent3D's own touch listeners ever see it. */
          touch-action: none;
        }
        .viewer__plan.has-selection-strip,
        .viewer__3d.has-selection-strip,
        .viewer__plan.has-measurement-bar,
        .viewer__3d.has-measurement-bar {
          height: calc(100% - var(--bar-height) - ${SELECTION_STRIP_HEIGHT_PX}px);
        }
        .viewer__plan.is-hidden,
        .viewer__3d.is-hidden {
          display: none;
        }
        .viewer.inspector-open .viewer__plan,
        .viewer.inspector-open .viewer__3d,
        .viewer.inspector-open freshness-notice {
          display: none;
        }
      </style>
      <div class="viewer">
        <div class="viewer__bar">
          <button type="button" class="viewer__back ui-button" aria-label="Files">${BACK_ICON}<span class="viewer__back-label">Files</span></button>
          <div class="viewer__status">loading…</div>
          <span class="viewer__scratch-indicator is-hidden">✎ Scratch edits — lost on reload</span>
          <span class="viewer__save-error"></span>
          <button type="button" class="viewer__save ui-button is-hidden" disabled>Save</button>
          <button type="button" class="viewer__reload ui-button is-hidden" title="Reload from Google Drive" aria-label="Reload from Google Drive">${RELOAD_ICON}</button>
          <button type="button" class="viewer__settings ui-button" title="Settings" aria-label="Settings">${SETTINGS_ICON}</button>
          <button type="button" class="viewer__measure ui-button" title="Measure" aria-label="Measure">${MEASURE_ICON}</button>
          <select class="viewer__level ui-field is-hidden" title="Level"></select>
          <button type="button" class="viewer__camera ui-button ui-button--outline is-hidden" title="Switch to Visitor view">Visitor</button>
          <div class="viewer__views" role="group" aria-label="View">
            <button type="button" class="viewer__toggle ui-button">3D</button>
            <button type="button" class="viewer__to3d ui-button">3D</button>
            <button type="button" class="viewer__garden ui-button" title="Switch to Garden view" disabled>Garden</button>
          </div>
          <freshness-notice></freshness-notice>
        </div>
        <div id="home-plan" class="viewer__plan"></div>
        <canvas id="home-3d-view" class="viewer__3d is-hidden" tabindex="1"></canvas>
        <div class="viewer__garden-view">
          <div class="viewer__garden-message" role="status"></div>
        </div>
        <measurement-overlay></measurement-overlay>
        <selection-strip></selection-strip>
        <measurement-bar></measurement-bar>
        <undo-redo-control></undo-redo-control>
      </div>
      <settings-dialog></settings-dialog>
      <save-conflict-dialog></save-conflict-dialog>
      <garden-data-dialog></garden-data-dialog>
      <input type="file" class="viewer__garden-file" accept=".json,application/json,text/plain" hidden />
      <furniture-inspector></furniture-inspector>
      <wall-inspector></wall-inspector>
      <room-inspector></room-inspector>
    `;

    this.#viewerEl = this.#require(".viewer");
    this.#statusEl = this.#require(".viewer__status");
    this.#scratchIndicatorEl = this.#require(".viewer__scratch-indicator");
    this.#planEl = this.#require("#home-plan");
    this.#view3DEl = this.#require("#home-3d-view");
    this.#toggleButton = this.#require<HTMLButtonElement>(".viewer__toggle");
    this.#cameraButton = this.#require<HTMLButtonElement>(".viewer__camera");
    this.#to3DButton = this.#require<HTMLButtonElement>(".viewer__to3d");
    this.#gardenButton = this.#require<HTMLButtonElement>(".viewer__garden");
    this.#gardenEl = this.#require(".viewer__garden-view");
    this.#gardenMessageEl = this.#require(".viewer__garden-message");
    this.#settingsDialog = this.#require("settings-dialog");
    this.#selectionStrip = this.#require("selection-strip");
    this.#undoRedoControl = this.#require("undo-redo-control");
    this.#furnitureInspector = this.#require("furniture-inspector");
    this.#wallInspector = this.#require("wall-inspector");
    this.#roomInspector = this.#require("room-inspector");
    this.#measureButton = this.#require<HTMLButtonElement>(".viewer__measure");
    this.#levelSelect = this.#require<HTMLSelectElement>(".viewer__level");
    this.#measurementOverlay = this.#require("measurement-overlay");
    this.#measurementBar = this.#require("measurement-bar");
    this.#saveButton = this.#require<HTMLButtonElement>(".viewer__save");
    this.#reloadButton = this.#require<HTMLButtonElement>(".viewer__reload");
    this.#saveErrorEl = this.#require(".viewer__save-error");
    this.#saveConflictDialog = this.#require("save-conflict-dialog");
    this.#freshnessNotice = this.#require("freshness-notice");
    this.#gardenDataDialog = this.#require("garden-data-dialog");
    this.#gardenFileInput = this.#require<HTMLInputElement>(".viewer__garden-file");
    this.#gardenFileInput.addEventListener("change", () => {
      const file = this.#gardenFileInput.files?.[0];
      // So that the same file can be chosen again.
      this.#gardenFileInput.value = "";
      if (file) void this.#importGardenData(file);
    });

    this.#followBarHeight();
    this.#require(".viewer__back").addEventListener("click", () => {
      history.back();
    });
    this.#toggleButton.addEventListener("click", () => {
      this.#setMode(this.#mode === "2d" ? "3d" : "2d");
    });
    this.#to3DButton.addEventListener("click", () => {
      this.#setMode("3d");
    });
    this.#gardenButton.addEventListener("click", () => {
      if (this.#mode !== "garden") this.#setMode("garden");
    });
    this.#cameraButton.addEventListener("click", () => {
      const mounted = this.#mounted;
      if (!mounted) return;
      const home3DController = mounted.controller.getHomeController3D();
      if (this.#isAerialView(mounted)) {
        home3DController.viewFromObserver();
      } else {
        home3DController.viewFromTop();
      }
      this.#updateCameraButton();
    });
    this.#require(".viewer__settings").addEventListener("click", () => {
      this.#settingsDialog.open(this.#settings, this.#home ? (this.#statusEl.textContent ?? "") : "", (next) => {
        this.#applySettings(next);
      });
    });
    this.#selectionStrip.addEventListener("inspect", () => {
      this.#mounted?.controller.getPlanController().modifySelectedItem();
    });
    this.#undoRedoControl.addEventListener("undo", () => this.#undo());
    this.#undoRedoControl.addEventListener("redo", () => this.#redo());
    this.#levelSelect.addEventListener("change", () => {
      const home = this.#home;
      if (!home) return;
      const level = home.getLevels()[Number(this.#levelSelect.value)];
      if (level) home.setSelectedLevel(level);
    });
    this.#measureButton.addEventListener("click", () => {
      if (this.#measurementState.status === "idle") {
        this.#enterMeasurementMode();
      } else {
        this.#exitMeasurementMode();
      }
    });
    this.#measurementOverlay.addEventListener("confirm", () => {
      this.#advanceMeasurement(confirmMeasurementPoint(this.#measurementState));
    });
    this.#measurementOverlay.addEventListener("cancel", () => {
      this.#advanceMeasurement(cancelMeasurement(this.#measurementState));
    });
    this.#measurementOverlay.addEventListener("toggle-snap", () => {
      this.#measurementState = toggleSnap(this.#measurementState);
    });
    this.#measurementBar.addEventListener("measure-again", () => {
      this.#advanceMeasurement(measureAgain(this.#measurementState));
    });
    this.#saveButton.addEventListener("click", () => {
      void this.#handleSave();
    });
    this.#reloadButton.addEventListener("click", () => this.#refreshFromDrive());
    // Attached to window, not `this`: the vendored PlanComponent's container
    // is never actually DOM-focusable (see PlanComponent.js — it calls
    // .focus() on touch/mouse press, but never sets a tabindex, so that call
    // is a no-op in every real browser), so document.activeElement stays on
    // <body> — an ancestor of this element, not a descendant — throughout
    // normal plan interaction. A listener on `this` would bubble-catch
    // nothing. "Scoped to the component's lifecycle" instead means this
    // add/remove pair is tied to connectedCallback/disconnectedCallback, not
    // a module-level listener added once and left forever regardless of
    // mount state.
    window.addEventListener("keydown", this.#handleKeydown);
    // A phone often stops a hidden page without any other event.
    document.addEventListener("visibilitychange", this.#keepGardenState);
    window.addEventListener("pagehide", this.#keepGardenState);
  }

  disconnectedCallback(): void {
    window.removeEventListener("keydown", this.#handleKeydown);
    document.removeEventListener("visibilitychange", this.#keepGardenState);
    window.removeEventListener("pagehide", this.#keepGardenState);
    this.#barObserver?.disconnect();
    this.#unsubscribeUndoRedo?.();
    this.#stopMeasurementLoop();
    this.#closeGardenView();
    if (this.#objectUrl) URL.revokeObjectURL(this.#objectUrl);
  }

  /**
   * The views start below the toolbar, whatever height it wraps to. The
   * engine resizes its canvases only on a window "resize" event.
   */
  #followBarHeight(): void {
    const bar = this.#require<HTMLElement>(".viewer__bar");
    let height = 0;
    this.#barObserver = new ResizeObserver(() => {
      // Not offsetHeight: it rounds, and leaves a gap or an overlap.
      const next = bar.getBoundingClientRect().height;
      if (next === height) return;
      height = next;
      this.#viewerEl.style.setProperty("--bar-height", `${height}px`);
      window.dispatchEvent(new Event("resize"));
    });
    this.#barObserver.observe(bar);
  }

  /**
   * `driveProvenance` is threaded through from the picker (see
   * driveProvenance.ts) and held for the life of this viewer session — it's
   * `null` for a plan opened via the local file picker, in which case the
   * Save button never renders (docs/adr/0011). `freshness` is set for a
   * cached copy (docs/adr/0015). Call this once per element.
   */
  loadFile(
    file: File,
    driveProvenance: DriveProvenance | null = null,
    freshness?: Promise<Freshness>,
  ): void {
    this.#fileName = file.name;
    this.#driveProvenance = driveProvenance;
    if (driveProvenance) this.#gardenState = getGardenState(driveProvenance.id);
    this.#updateSaveButton();
    if (driveProvenance && freshness) this.#watchFreshness(driveProvenance, freshness);
    const url = URL.createObjectURL(file);
    this.#objectUrl = url;

    loadHomeFromUrl(url, (progress) => {
      this.#statusEl.textContent = `Loading… ${Math.round(progress.percentage * 100)}%`;
    })
      .then((home) => {
        // The user left, or a reload replaced this viewer. The container ids
        // now belong to another viewer.
        if (!this.isConnected) return;
        this.#home = home;
        this.#mounted = mountViewer(
          home,
          "home-plan",
          "home-3d-view",
          {
            unit: this.#settings.unit,
            backgroundImage: {
              visible: this.#settings.showBackgroundImage,
              opacity: this.#settings.backgroundImageOpacity,
            },
          },
          (controller, lengthUnit) => this.#openFurnitureInspector(controller, lengthUnit),
          (controller, lengthUnit) => this.#openWallInspector(controller, lengthUnit),
          (controller) => this.#openRoomInspector(controller),
        );
        home.addSelectionListener({
          selectionChanged: (event) =>
            this.#updateSelectionStrip(event.getSelectedItems()),
        });
        this.#updateSelectionStrip(home.getSelectedItems());
        this.#updateStatusText();
        this.#updateLevelSwitcher();
        this.#unsubscribeUndoRedo?.();
        this.#unsubscribeUndoRedo = this.#mounted.undoRedo.subscribe(() => {
          this.#updateScratchIndicator();
          this.#updateUndoRedoControl();
        });
        this.#updateScratchIndicator();
        this.#updateUndoRedoControl();
        this.#updateCameraButton();
        this.#gardenButton.disabled = false;
        this.#restoreLastView();
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        this.#statusEl.textContent = `Error: ${message}`;
        this.#statusEl.classList.add("is-error");
        console.error(error);
      });
    // Not revoked here: the engine treats embedded resources (textures,
    // furniture models) as zip-internal URLs resolved lazily against this
    // same blob URL, well after the initial home parse resolves. Revoking
    // eagerly breaks those later fetches. See disconnectedCallback for the
    // actual cleanup point.
  }

  #watchFreshness(provenance: DriveProvenance, freshness: Promise<Freshness>): void {
    this.#freshnessNotice.watch(freshness, this.#freshnessHandlers(provenance));
  }

  /** Loads the plan again if Drive has a newer version. The page stays. Call it in a tap (see driveAuth.ts). */
  #refreshFromDrive(): void {
    const provenance = this.#driveProvenance;
    if (!provenance || this.#saving) return;
    this.#freshnessNotice.refresh(
      checkFreshness(provenance, getAccessToken()),
      this.#freshnessHandlers(provenance),
    );
  }

  #freshnessHandlers(provenance: DriveProvenance): FreshnessHandlers {
    return {
      isDirty: () => !(this.#mounted?.undoRedo.isClean() ?? true),
      download: () => this.#downloadLatest(provenance),
      onGone: () => void forgetRecentPlan(provenance.id),
    };
  }

  /** Views that this build does not know stay in 2D. */
  #restoreLastView(): void {
    const provenance = this.#driveProvenance;
    if (!provenance) return;
    const lastView = getLastView(provenance.id);
    if (lastView === "3d" || lastView === "garden") this.#setMode(lastView);
  }

  get driveProvenance(): DriveProvenance | null {
    return this.#driveProvenance;
  }

  #applySettings(next: AppSettings): void {
    this.#settings = next;
    saveSettings(next);
    if (this.#mounted) {
      applyUnit(this.#mounted.preferences, next.unit);
      setBackgroundImageDisplaySettings({
        visible: next.showBackgroundImage,
        opacity: next.backgroundImageOpacity,
      });
      this.#mounted.planView.repaint();
    }
    this.#updateStatusText();
    this.#updateSelectionStrip(this.#selectedItems);
  }

  /**
   * The plan/3D containers are hidden (display:none via "inspector-open"),
   * not merely overlaid — otherwise the software keyboard shrinks the
   * visual viewport, fires a window resize, and PlanComponent recomputes its
   * canvas behind the modal (see issue #6). The resize dispatch on close
   * mirrors #setMode's own nudge, restoring both views at the right size.
   */
  #openFurnitureInspector(controller: HomeFurnitureController, lengthUnit: LengthUnitValue): void {
    this.#viewerEl.classList.add("inspector-open");
    this.#furnitureInspector.open(controller, this.#settings.unit, lengthUnit, () => {
      this.#viewerEl.classList.remove("inspector-open");
      window.dispatchEvent(new Event("resize"));
    });
  }

  /**
   * WallController exposes no accessor back to the Wall(s) it's editing
   * (only the home does, via its own private field) — the already-tracked
   * selection from the selection listener is the only place to read the
   * concrete Wall this inspector needs for its inherited-height display
   * (see wallFieldModel.ts). Restricted to a single-wall selection, matching
   * the rest of this feature's scope (see docs/adr's parent spec: rubber-band
   * multi-selection is unreachable by touch).
   */
  #openWallInspector(controller: WallController, lengthUnit: LengthUnitValue): void {
    const wall = this.#selectedItems.find((item): item is Wall => item instanceof Wall);
    if (!wall) return;

    this.#viewerEl.classList.add("inspector-open");
    this.#wallInspector.open(controller, wall, this.#settings.unit, lengthUnit, () => {
      this.#viewerEl.classList.remove("inspector-open");
      window.dispatchEvent(new Event("resize"));
    });
  }

  /**
   * RoomController exposes no accessor back to the Room(s) it's editing —
   * same gap as WallController (see #openWallInspector) — so the raw Room
   * this inspector needs for its geometry fields (RoomController has none;
   * see roomFieldModel.ts) comes from the already-tracked selection instead.
   */
  #openRoomInspector(controller: RoomController): void {
    const room = this.#selectedItems.find((item): item is Room => item instanceof Room);
    if (!room) return;

    this.#viewerEl.classList.add("inspector-open");
    this.#roomInspector.open(controller, room, this.#settings.unit, () => {
      this.#viewerEl.classList.remove("inspector-open");
      window.dispatchEvent(new Event("resize"));
    });
  }

  #updateSelectionStrip(items: readonly Selectable[]): void {
    this.#selectedItems = items;
    const visibilityChanged = this.#selectionStrip.update(items, this.#settings.unit);
    this.#planEl.classList.toggle("has-selection-strip", items.length > 0);
    this.#view3DEl.classList.toggle("has-selection-strip", items.length > 0);
    this.#undoRedoControl.setHasBottomBar(items.length > 0);
    if (visibilityChanged) {
      // Same reasoning as #setMode: a CSS height change alone doesn't
      // trigger PlanComponent's canvas resize, only a window "resize" event
      // does.
      window.dispatchEvent(new Event("resize"));
    }
  }

  #updateStatusText(): void {
    const home = this.#home;
    if (!home) return;
    this.#statusEl.classList.add("is-loaded");
    const levelCount = home.getLevels().length || 1;
    const totalArea = formatTotalFloorArea(home, this.#settings.unit);
    this.#statusEl.textContent =
      `Loaded "${home.getName() ?? this.#fileName}" — levels: ${levelCount}, ` +
      `rooms: ${home.getRooms().length}, walls: ${home.getWalls().length}, ` +
      `furniture: ${home.getFurniture().length}, floor area: ${totalArea}`;
  }

  /**
   * Populates the toolbar's level dropdown from the loaded home (#7) — hidden
   * entirely for single-level plans, per the acceptance criteria. Run once on
   * load: nothing else in this app adds/removes/renames levels at runtime, so
   * there's no listener keeping this in sync afterwards.
   */
  #updateLevelSwitcher(): void {
    const home = this.#home;
    if (!home) return;
    const levels = home.getLevels();
    this.#levelSelect.classList.toggle("is-hidden", !isLevelSwitcherVisible(levels));
    this.#levelSelect.innerHTML = "";
    for (const { index, name } of buildLevelOptions(levels)) {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = name;
      this.#levelSelect.appendChild(option);
    }
    const selectedIndex = findSelectedLevelIndex(levels, home.getSelectedLevel());
    if (selectedIndex >= 0) this.#levelSelect.value = String(selectedIndex);
  }

  /**
   * Reads isClean() from #21's undo/redo state — not Home's own
   * isModified() flag, which this app's shell never used to set (see
   * docs/adr/0001) and which now can turn true as an unrelated side effect
   * of implementing createHomeView. Wording deliberately avoids "unsaved" —
   * per ADR-0001 there is no save path, only scratch edits discarded on
   * reload.
   */
  #updateScratchIndicator(): void {
    const isClean = this.#mounted?.undoRedo.isClean() ?? true;
    this.#scratchIndicatorEl.classList.toggle("is-hidden", isClean);
    this.#updateSaveButton();
  }

  /**
   * Renders only for Drive-provenance plans (docs/adr/0011), and stays
   * disabled until the modified indicator is active, per docs/adr/0012 —
   * plus while a save is already in flight, so a second tap can't race the
   * first.
   */
  #updateSaveButton(): void {
    const hasProvenance = this.#driveProvenance !== null;
    this.#saveButton.classList.toggle("is-hidden", !hasProvenance);
    const isClean = this.#mounted?.undoRedo.isClean() ?? true;
    this.#saveButton.disabled = !hasProvenance || isClean || this.#saving;
    this.#reloadButton.classList.toggle("is-hidden", !hasProvenance);
    this.#reloadButton.disabled = this.#saving;
    this.#viewerEl.classList.toggle("has-edits", !isClean);
  }

  /**
   * Tapping Save is itself the deliberate action — no confirmation dialog
   * on top of the tap (docs/adr/0012). The access token is requested
   * synchronously from this handler (a real user gesture), matching
   * driveAuth.ts's requirement. Immediately before uploading, re-checks the
   * Drive file's `modifiedTime` against the value captured at load
   * (docs/adr/0012's conflict guard, #32) — a match proceeds with the
   * unconditional overwrite #31 already did; a mismatch blocks the upload
   * and hands off to the conflict dialog instead. A failed upload leaves
   * in-memory edits untouched — nothing here mutates `home` — so the user
   * can just retry.
   */
  async #handleSave(): Promise<void> {
    const provenance = this.#driveProvenance;
    const home = this.#home;
    const mounted = this.#mounted;
    if (!provenance || !home || !mounted || this.#saving) return;

    await this.#runSaveOperation(async () => {
      const accessToken = await getAccessToken();
      const latest = await getDriveFileMetadata(provenance.id, accessToken);
      if (latest.modifiedTime !== provenance.modifiedTime) {
        // Deliberately not re-checked again before "overwrite anyway" fires:
        // that choice is the user already declaring "replace whatever's
        // there," so a second conflict prompt for the same decision would
        // just contradict the choice they already made.
        this.#saveConflictDialog.open({
          onDiscardAndReload: () => void this.#discardAndReloadFromDrive(provenance),
          onSaveAsNewFile: () =>
            void this.#runSaveOperation(() => this.#saveAsNewDriveFile(home, mounted, provenance)),
          onOverwriteAnyway: () =>
            void this.#runSaveOperation(() => this.#writeToExistingDriveFile(home, mounted, provenance)),
        });
        return;
      }
      await this.#writeToExistingDriveFile(home, mounted, provenance, accessToken);
    });
  }

  /**
   * Shared `#saving`/error/button bookkeeping around every Drive write —
   * the conflict-free path from #handleSave and both dialog-triggered
   * choices that still write (overwrite-anyway, save-as-new) all need it.
   */
  async #runSaveOperation(operation: () => Promise<void>): Promise<void> {
    this.#saving = true;
    this.#saveErrorEl.textContent = "";
    this.#updateSaveButton();
    try {
      await operation();
    } catch (error) {
      this.#reportSaveError(error);
    } finally {
      this.#saving = false;
      this.#updateSaveButton();
    }
  }

  /**
   * The unconditional `files.update` overwrite — used both by the
   * conflict-free path and by the "overwrite anyway" conflict choice. Takes
   * an already-fetched `accessToken` when the caller has one (the
   * conflict-free path, from the same gesture as its `modifiedTime` check);
   * fetches its own otherwise, since "overwrite anyway" fires from its own
   * later gesture (the dialog click).
   */
  async #writeToExistingDriveFile(
    home: Home,
    mounted: MountedViewer,
    provenance: DriveProvenance,
    accessToken?: string,
  ): Promise<void> {
    const token = accessToken ?? (await getAccessToken());
    const blob = await writeHomeToBlob(home, provenance.name);
    const { modifiedTime } = await uploadDriveFile(provenance.id, blob, token);
    this.#adoptSavedVersion({ ...provenance, modifiedTime }, blob, mounted);
  }

  /**
   * "Save my edits as a new file" — uploads via `files.create`, leaving the
   * conflicting original untouched, and adopts the new file's id as this
   * session's Drive provenance so a subsequent Save targets it
   * (docs/adr/0012). Fetches its own access token from its own gesture (the
   * dialog click), same reasoning as #writeToExistingDriveFile's
   * overwrite-anyway path.
   */
  async #saveAsNewDriveFile(
    home: Home,
    mounted: MountedViewer,
    provenance: DriveProvenance,
  ): Promise<void> {
    const accessToken = await getAccessToken();
    const blob = await writeHomeToBlob(home, provenance.name);
    const { id, modifiedTime } = await createDriveFile(provenance.name, blob, accessToken);
    this.#adoptSavedVersion({ id, name: provenance.name, modifiedTime }, blob, mounted);
    rememberLastView(id, this.#mode);
  }

  /** `blob` is now the latest Drive version of the open plan. */
  #adoptSavedVersion(saved: DriveProvenance, blob: Blob, mounted: MountedViewer): void {
    this.#driveProvenance = saved;
    rememberPlan(saved, blob);
    this.#freshnessNotice.dismiss();
    mounted.undoRedo.markClean();
    this.#updateScratchIndicator();
  }

  /** "Discard my edits and reload the latest version" (docs/adr/0012). */
  async #discardAndReloadFromDrive(provenance: DriveProvenance): Promise<void> {
    this.#saveErrorEl.textContent = "";
    try {
      const show = await this.#downloadLatest(provenance);
      show();
    } catch (error) {
      this.#reportSaveError(error);
    }
  }

  /**
   * Downloads the current Drive file. Call it in a tap (see driveAuth.ts).
   * The returned step replaces this viewer with one for the new version,
   * which drops all scratch edits. It does nothing if the user left the plan
   * or a Save is in progress. Save is disabled during the download.
   */
  async #downloadLatest(provenance: DriveProvenance): Promise<() => void> {
    if (this.#saving) throw new Error("A save is in progress");
    this.#saving = true;
    this.#updateSaveButton();
    let download;
    try {
      download = await downloadPlan(provenance.id, await getAccessToken());
    } catch (error) {
      this.#forgetIfGone(error, provenance.id);
      throw error;
    } finally {
      this.#saving = false;
      this.#updateSaveButton();
    }
    const { blob, metadata } = download;
    return () => {
      if (!this.isConnected || this.#saving) return;
      rememberPlan(metadata, blob);
      this.dispatchEvent(
        new CustomEvent<FileSelectedDetail>("plan-reload", {
          detail: { file: toPlanFile(blob, metadata.name), driveProvenance: metadata },
          bubbles: true,
        }),
      );
    };
  }

  /** A file that is gone from Drive leaves Recent. The open plan stays. */
  #forgetIfGone(error: unknown, id: string): void {
    if (error instanceof DriveFileNotFoundError) forgetRecentPlan(id);
  }

  #reportSaveError(error: unknown): void {
    const provenance = this.#driveProvenance;
    if (provenance) this.#forgetIfGone(error, provenance.id);
    const message = error instanceof Error ? error.message : String(error);
    this.#saveErrorEl.textContent = `Save failed: ${message}`;
    console.error(error);
  }

  /** Feeds the floating touch control (#22) from the same state the keyboard shortcut reads. */
  #updateUndoRedoControl(): void {
    const undoRedo = this.#mounted?.undoRedo;
    this.#undoRedoControl.update(undoRedo?.canUndo() ?? false, undoRedo?.canRedo() ?? false);
    this.#updateGardenHistory();
  }

  #updateGardenHistory(): void {
    const undoRedo = this.#mounted?.undoRedo;
    this.#gardenView?.setHistory(undoRedo?.canUndo() ?? false, undoRedo?.canRedo() ?? false);
  }

  #undo(): void {
    const undoRedo = this.#mounted?.undoRedo;
    if (!undoRedo?.canUndo()) return;
    undoRedo.undo();
    this.#reloadGardenView();
  }

  #redo(): void {
    const undoRedo = this.#mounted?.undoRedo;
    if (!undoRedo?.canRedo()) return;
    undoRedo.redo();
    this.#reloadGardenView();
  }

  #setMode(mode: ViewMode): void {
    const previous = this.#mode;
    this.#mode = mode;
    // Garden view is remembered only after it loads (see #openGardenView). If it
    // crashes the page, the plan then opens in 2D and not in the same crash.
    this.#rememberView(mode === "garden" ? "2d" : mode);
    this.#planEl.classList.toggle("is-hidden", mode !== "2d");
    this.#view3DEl.classList.toggle("is-hidden", mode !== "3d");
    this.#toggleButton.textContent = mode === "2d" ? "3D" : "2D";
    this.#viewerEl.classList.toggle("is-garden", mode === "garden");
    this.#gardenButton.classList.toggle("is-active", mode === "garden");
    if (mode === "garden" && previous !== "garden") void this.#openGardenView();
    if (mode !== "garden" && previous === "garden") this.#closeGardenView();
    this.#cameraButton.classList.toggle("is-hidden", mode !== "3d");
    // PlanComponent/HomeComponent3D only recompute their canvas size on a
    // window "resize" event (see their windowResizeListener); a CSS
    // display:none -> visible toggle alone leaves a just-shown view's canvas
    // stuck at the zero size it had while hidden.
    window.dispatchEvent(new Event("resize"));
  }

  #rememberView(view: ViewMode): void {
    if (this.#driveProvenance) rememberLastView(this.#driveProvenance.id, view);
  }

  async #openGardenView(): Promise<void> {
    const home = this.#home;
    if (!home) return;
    const visit = ++this.#gardenVisit;
    this.#gardenMessageEl.textContent = "Loading Garden view…";
    try {
      const { openGardenView } = await import("../garden/gardenView.ts");
      if (visit !== this.#gardenVisit) return;
      cacheGardenFiles();
      const actions = {
        exportData: () => void this.#exportGardenData(),
        importData: () => this.#gardenFileInput.click(),
        undo: () => this.#undo(),
        redo: () => this.#redo(),
      };
      const view = openGardenView(this.#gardenEl, home, actions, this.#gardenState);
      this.#gardenView = view;
      this.#updateGardenHistory();
      await view.ready;
      if (visit !== this.#gardenVisit) return;
      this.#rememberView("garden");
      const failures = view.getStats()?.failures ?? 0;
      const problem = view.getProblem();
      this.#gardenMessageEl.textContent = [
        problem,
        failures > 0 ? `Garden view could not show parts of the house (${failures}).` : null,
      ]
        .filter(Boolean)
        .join(" ");
    } catch (error) {
      console.error(error);
      if (visit !== this.#gardenVisit) return;
      const message = error instanceof Error ? error.message : String(error);
      const hint = navigator.onLine ? "" : " Open Garden view once with a network connection.";
      this.#gardenMessageEl.textContent = `Garden view failed: ${message}${hint}`;
    }
  }

  /** Also for the next time that this Drive plan opens. */
  #keepGardenState = (): void => {
    const state = this.#gardenView?.getState();
    if (!state) return;
    // A view that still loads has no pose. The one before it has.
    this.#gardenState = { ...this.#gardenState, ...state };
    if (this.#driveProvenance) rememberGardenState(this.#driveProvenance.id, this.#gardenState);
  };

  #closeGardenView(): void {
    this.#keepGardenState();
    this.#gardenVisit++;
    this.#gardenView?.dispose();
    this.#gardenView = null;
  }

  /** Garden view builds its scene once, so a changed plan needs a new one. */
  #reloadGardenView(): void {
    if (this.#mode !== "garden") return;
    this.#closeGardenView();
    void this.#openGardenView();
  }

  async #exportGardenData(): Promise<void> {
    // Loaded with Garden view, so that the other views do not load garden code.
    const { exportFileName, exportText, GARDEN_DATA_PROPERTY, listPlanObjects } = await import(
      "../garden/gardenView.ts"
    );
    const home = this.#home;
    if (!home) return;
    const stored = home.getProperty(GARDEN_DATA_PROPERTY);
    const name = exportFileName(this.#fileName);
    const url = URL.createObjectURL(
      new Blob([exportText(stored, listPlanObjects(home))], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    // The download can start after this task, mainly on a phone.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    this.#gardenDataDialog.open({
      title: "Garden data exported",
      text: [
        `The file ${name} is in your downloads.`,
        ...(stored === null
          ? ["This plan has no garden data yet. The file is a start file with the IDs of the plan objects."]
          : []),
      ],
    });
  }

  /** Reads the file and lists all problems before it changes the plan. */
  async #importGardenData(file: File): Promise<void> {
    const { checkImport, GARDEN_DATA_PROPERTY, indexPlan, MAX_IMPORT_BYTES } = await import("../garden/gardenView.ts");
    const rejected = (errors: string[]): void =>
      this.#gardenDataDialog.open({
        title: "Not imported",
        text: [`${file.name} cannot be imported. The plan did not change.`],
        errors,
      });
    if (file.size > MAX_IMPORT_BYTES) {
      rejected([`The file is larger than ${MAX_IMPORT_BYTES / 1024 / 1024} MB.`]);
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch (error) {
      rejected([`The file cannot be read: ${error instanceof Error ? error.message : String(error)}`]);
      return;
    }
    const home = this.#home;
    if (!home || !this.isConnected) return;
    let check: ReturnType<typeof checkImport>;
    try {
      check = checkImport(text, indexPlan(home), home.getProperty(GARDEN_DATA_PROPERTY));
    } catch (error) {
      // For example a stack overflow, from values that are nested very deeply.
      rejected([`The file cannot be read: ${error instanceof Error ? error.message : String(error)}`]);
      return;
    }
    if (!check.ok) {
      rejected(check.errors);
    } else if (check.unchanged) {
      this.#gardenDataDialog.open({
        title: "Nothing to import",
        text: ["The plan already has this garden data."],
        warnings: check.warnings,
      });
    } else if (check.warnings.length > 0) {
      this.#gardenDataDialog.open({
        title: "Import with warnings?",
        text: ["The plan did not change yet. The app ignores what it does not know."],
        warnings: check.warnings,
        actions: [{ label: "Import", run: () => this.#applyGardenData(GARDEN_DATA_PROPERTY, check.value) }],
        closeLabel: "Cancel",
        question: true,
      });
    } else {
      this.#applyGardenData(GARDEN_DATA_PROPERTY, check.value);
    }
  }

  #applyGardenData(property: string, value: string): void {
    const home = this.#home;
    const mounted = this.#mounted;
    if (!home || !mounted) return;
    setPropertyUndoably(mounted.controller.getUndoableEditSupport(), home, property, value);
    this.#reloadGardenView();
    this.#gardenDataDialog.open({
      title: "Garden data imported",
      text: [
        this.#driveProvenance
          ? "Save the plan to keep the import on Google Drive."
          : "This plan is a local file, so it has no Save. The import is lost when you close the plan. Keep the JSON file.",
      ],
      actions: [{ label: "Undo", run: () => this.#undo() }],
      closeLabel: "OK",
    });
  }

  #isAerialView(mounted: MountedViewer): boolean {
    return mounted.home.getCamera() === mounted.home.getTopCamera();
  }

  /**
   * Button label/title show the camera you'd switch *to* (mirrors
   * #setMode's 2D/3D toggle) — read fresh from home.getCamera() rather than
   * tracked local state, since the file's own saved camera (issue #3) is the
   * source of truth on load, not a forced default.
   */
  #updateCameraButton(): void {
    const mounted = this.#mounted;
    if (!mounted) return;
    const isAerial = this.#isAerialView(mounted);
    this.#cameraButton.textContent = isAerial ? "Visitor" : "Aerial";
    this.#cameraButton.title = isAerial ? "Switch to Visitor view" : "Switch to Aerial view";
  }

  /**
   * Entering Measurement mode (#26): clears selection (hides the selection
   * strip via the same reactive listener normal deselection uses), forces
   * PANNING so normal object selection/dragging is unreachable for the whole
   * session, disables the 2D/3D toggle, and forces the 2D view — the pin's
   * screen-to-world conversion only makes sense against the plan view.
   */
  #enterMeasurementMode(): void {
    const mounted = this.#mounted;
    if (!mounted || this.#measurementState.status !== "idle") return;

    mounted.home.setSelectedItems([]);
    mounted.controller.getPlanController().setMode(PlanController.Mode.PANNING_$LI$());
    this.#toggleButton.disabled = true;
    this.#gardenButton.disabled = true;
    this.#measureButton.classList.add("is-active");
    this.#measureButton.title = "Exit measurement";
    if (this.#mode !== "2d") this.#setMode("2d");

    this.#measurementOverlay.setActive(true);
    this.#measurementState = startMeasurement();
    this.#startMeasurementLoop();
  }

  /**
   * Reverts everything #enterMeasurementMode changed, discarding whatever
   * measurement was in progress or completed — reached both from the
   * toolbar toggle and from the overlay's own Cancel control (see
   * measurementModel.ts's cancel/exit transitions, which both resolve to the
   * idle state this method is keyed off of).
   */
  #exitMeasurementMode(): void {
    if (this.#measurementState.status === "idle") return;

    this.#stopMeasurementLoop();
    this.#measurementState = exitMeasurement();
    this.#mounted?.controller.getPlanController().setMode(PlanController.Mode.SELECTION_$LI$());
    this.#toggleButton.disabled = false;
    this.#gardenButton.disabled = false;
    this.#measureButton.classList.remove("is-active");
    this.#measureButton.title = "Measure";

    this.#measurementOverlay.setActive(false);
    this.#setMeasurementBar(null);
    this.#undoRedoControl.setHasBottomBar(this.#selectedItems.length > 0);
  }

  /** Confirm/measure-again transitions: update the model, then the bar/overlay chrome that isn't per-frame. */
  #advanceMeasurement(next: MeasurementState): void {
    if (next.status === "idle") {
      this.#exitMeasurementMode();
      return;
    }

    this.#measurementState = next;
    const distanceText =
      next.status === "complete" ? formatMeasurementFinalDistance(next, this.#settings.unit) : null;
    this.#setMeasurementBar(distanceText);
    this.#undoRedoControl.setHasBottomBar(distanceText !== null);
  }

  /**
   * Shows/hides the completed-measurement bar and shrinks the plan/3D
   * containers to match (mirroring #updateSelectionStrip's own
   * has-selection-strip dance) — shared by both places a measurement can
   * stop being "complete": exiting the mode entirely, or measuring again.
   */
  #setMeasurementBar(distanceText: string | null): void {
    this.#measurementBar.update(distanceText);
    this.#measurementOverlay.setHasBar(distanceText !== null);
    this.#planEl.classList.toggle("has-measurement-bar", distanceText !== null);
    this.#view3DEl.classList.toggle("has-measurement-bar", distanceText !== null);
    // Same reasoning as #updateSelectionStrip: a CSS height change alone
    // doesn't trigger PlanComponent's canvas resize, only a window "resize"
    // event does.
    window.dispatchEvent(new Event("resize"));
  }

  #startMeasurementLoop(): void {
    const tick = () => {
      this.#measurementTick();
      this.#measurementRafId = requestAnimationFrame(tick);
    };
    this.#measurementRafId = requestAnimationFrame(tick);
  }

  #stopMeasurementLoop(): void {
    if (this.#measurementRafId !== null) {
      cancelAnimationFrame(this.#measurementRafId);
      this.#measurementRafId = null;
    }
  }

  /**
   * Runs every frame while Measurement mode is active: re-reads the world
   * point under the fixed screen-center pin, resolves it against snap
   * geometry (#27) unless the tool's own toggle has snapping off, and
   * reprojects it plus already-confirmed points back to pixels, so the drawn
   * line keeps tracking further panning/zooming even after completion.
   */
  #measurementTick(): void {
    const mounted = this.#mounted;
    const state = this.#measurementState;
    if (!mounted || state.status === "idle") return;

    const rect = this.#planEl.getBoundingClientRect();
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const worldX = mounted.planView.convertXPixelToModel(centerX);
    const worldY = mounted.planView.convertYPixelToModel(centerY);

    if (state.status === "placing-start" || state.status === "placing-end") {
      const resolved = resolveMeasurementPoint(
        { x: worldX, y: worldY },
        mounted.home,
        state.snapEnabled,
        DEFAULT_SNAP_THRESHOLD_CM,
      );
      this.#measurementState = updateMeasurementCandidate(state, resolved);
    }

    const current = this.#measurementState;
    const startPx =
      current.status === "placing-end" || current.status === "complete"
        ? {
            x: mounted.planView.convertXModelToPixel(current.start.x),
            y: mounted.planView.convertYModelToPixel(current.start.y),
          }
        : null;
    const endPx =
      current.status === "complete"
        ? {
            x: mounted.planView.convertXModelToPixel(current.end.x),
            y: mounted.planView.convertYModelToPixel(current.end.y),
          }
        : null;
    const candidatePx =
      (current.status === "placing-start" || current.status === "placing-end") && current.candidate
        ? {
            x: mounted.planView.convertXModelToPixel(current.candidate.x),
            y: mounted.planView.convertYModelToPixel(current.candidate.y),
          }
        : null;
    const placing =
      current.status === "placing-start" ? "start" : current.status === "placing-end" ? "end" : null;

    this.#measurementOverlay.render({
      placing,
      liveDistanceText: formatMeasurementLiveDistance(current, this.#settings.unit),
      startPx,
      endPx,
      candidatePx,
      snapEnabled:
        current.status === "placing-start" || current.status === "placing-end" ? current.snapEnabled : null,
    });
  }

  /** Test seam: exposes the mounted engine objects without a window global. */
  getMountedViewer(): MountedViewer | null {
    return this.#mounted;
  }

  /** Test seam: null unless Garden view is open. */
  getGardenView(): GardenView | null {
    return this.#gardenView;
  }

  #require<T extends Element>(selector: string): T {
    const el = this.querySelector<T>(selector);
    if (!el) throw new Error(`PlanViewerScreen: missing ${selector}`);
    return el;
  }
}

customElements.define("plan-viewer-screen", PlanViewerScreen);

declare global {
  interface HTMLElementTagNameMap {
    "plan-viewer-screen": PlanViewerScreen;
  }
}
