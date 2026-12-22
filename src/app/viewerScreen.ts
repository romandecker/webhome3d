import type { DriveProvenance, FileSelectedDetail } from "./driveProvenance.ts";
import { getAccessToken } from "./driveAuth.ts";
import { createDriveFile, uploadDriveFile } from "./driveUpload.ts";
import { DriveFileNotFoundError } from "./driveDownload.ts";
import { getDriveFileMetadata } from "./driveMetadata.ts";
import {
  downloadPlan,
  forgetRecentPlan,
  getLastView,
  rememberLastView,
  rememberPlan,
  toPlanFile,
} from "./drivePlans.ts";
import type { Freshness } from "./freshness.ts";
import type { FreshnessNotice } from "./freshnessNotice.ts";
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
import type { GardenView } from "../garden/gardenView.ts";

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
  #barObserver: ResizeObserver | null = null;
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
    // Garden view does not allow edits, and builds its scene only once.
    if (this.#mode === "garden") return;
    const undoRedo = this.#mounted?.undoRedo;
    if (!undoRedo) return;

    if (isUndoShortcut(event, this.#isMac)) {
      if (!undoRedo.canUndo()) return;
      event.preventDefault();
      undoRedo.undo();
    } else if (isRedoShortcut(event, this.#isMac)) {
      if (!undoRedo.canRedo()) return;
      event.preventDefault();
      undoRedo.redo();
    }
  };

  connectedCallback(): void {
    this.innerHTML = `
      <style>
        .viewer {
          position: relative;
          height: 100%;
        }
        .viewer__bar {
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          z-index: 10;
          display: flex;
          align-items: center;
          gap: 0.5rem;
          background: #222;
          color: #fff;
          padding: 6px 10px;
          font-size: 12px;
        }
        .viewer__status {
          flex: 1;
          white-space: pre-wrap;
        }
        /* A phone has no room for the status beside all the buttons. It gets
           its own row, so the Garden button stays on screen. */
        @media (max-width: 600px) {
          .viewer__bar {
            flex-wrap: wrap;
          }
          .viewer__status {
            flex-basis: 100%;
            order: 1;
          }
        }
        .viewer__bar button {
          font-size: 12px;
          padding: 4px 8px;
          min-width: 32px;
          min-height: 28px;
          border: none;
          border-radius: 4px;
          background: #444;
          color: #fff;
          line-height: 1;
        }
        .viewer__bar button.is-active {
          background: #ff9800;
          color: #000;
        }
        .viewer__bar button:disabled {
          opacity: 0.4;
        }
        .viewer__scratch-indicator {
          font-style: italic;
          opacity: 0.8;
        }
        .viewer__scratch-indicator.is-hidden {
          display: none;
        }
        .viewer__camera.is-hidden {
          display: none;
        }
        .viewer__level {
          font-size: 12px;
          padding: 4px 6px;
          min-height: 28px;
          min-width: 0;
          max-width: 84px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          border: none;
          border-radius: 4px;
          background: #444;
          color: #fff;
        }
        .viewer__level.is-hidden {
          display: none;
        }
        .viewer__save.is-hidden {
          display: none;
        }
        .viewer__save-error {
          color: #ff6b6b;
        }
        .viewer__save-error:empty {
          display: none;
        }
        .viewer__plan,
        .viewer__3d {
          position: absolute;
          top: 32px;
          left: 0;
          width: 100%;
          height: calc(100% - 32px);
        }
        .viewer__to3d,
        .viewer__garden-view {
          display: none;
        }
        .viewer__garden-view {
          position: absolute;
          /* The toolbar wraps on a phone. The controls of Garden view must
             not lie below it. */
          top: var(--bar-height, 32px);
          left: 0;
          width: 100%;
          height: calc(100% - var(--bar-height, 32px));
          overflow: hidden;
        }
        .viewer__garden-message {
          position: absolute;
          top: 40%;
          left: 0;
          right: 0;
          z-index: 1;
          text-align: center;
          text-shadow: 0 0 4px #fff, 0 0 8px #fff;
          pointer-events: none;
        }
        .viewer.is-garden .viewer__garden-view {
          display: block;
        }
        .viewer.is-garden .viewer__to3d {
          display: inline-block;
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
          height: calc(100% - 32px - ${SELECTION_STRIP_HEIGHT_PX}px);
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
          <button type="button" class="viewer__back">← Files</button>
          <div class="viewer__status">loading…</div>
          <span class="viewer__scratch-indicator is-hidden">✎ Scratch edits — lost on reload</span>
          <span class="viewer__save-error"></span>
          <button type="button" class="viewer__save is-hidden" disabled>Save</button>
          <button type="button" class="viewer__settings" title="Settings">⚙</button>
          <button type="button" class="viewer__measure" title="Measure">📏</button>
          <select class="viewer__level is-hidden" title="Level"></select>
          <button type="button" class="viewer__camera is-hidden" title="Switch to Visitor view">Visitor</button>
          <button type="button" class="viewer__toggle">3D</button>
          <button type="button" class="viewer__to3d">3D</button>
          <button type="button" class="viewer__garden" title="Switch to Garden view" disabled>Garden</button>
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
    this.#saveErrorEl = this.#require(".viewer__save-error");
    this.#saveConflictDialog = this.#require("save-conflict-dialog");
    this.#freshnessNotice = this.#require("freshness-notice");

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
      this.#settingsDialog.open(this.#settings, (next) => {
        this.#applySettings(next);
      });
    });
    this.#selectionStrip.addEventListener("inspect", () => {
      this.#mounted?.controller.getPlanController().modifySelectedItem();
    });
    this.#undoRedoControl.addEventListener("undo", () => {
      const undoRedo = this.#mounted?.undoRedo;
      if (undoRedo?.canUndo()) undoRedo.undo();
    });
    this.#undoRedoControl.addEventListener("redo", () => {
      const undoRedo = this.#mounted?.undoRedo;
      if (undoRedo?.canRedo()) undoRedo.redo();
    });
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
    const bar = this.#require<HTMLElement>(".viewer__bar");
    this.#barObserver = new ResizeObserver(() => {
      this.#viewerEl.style.setProperty("--bar-height", `${bar.offsetHeight}px`);
    });
    this.#barObserver.observe(bar);
  }

  disconnectedCallback(): void {
    window.removeEventListener("keydown", this.#handleKeydown);
    this.#barObserver?.disconnect();
    this.#unsubscribeUndoRedo?.();
    this.#stopMeasurementLoop();
    this.#closeGardenView();
    if (this.#objectUrl) URL.revokeObjectURL(this.#objectUrl);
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
        console.error(error);
      });
    // Not revoked here: the engine treats embedded resources (textures,
    // furniture models) as zip-internal URLs resolved lazily against this
    // same blob URL, well after the initial home parse resolves. Revoking
    // eagerly breaks those later fetches. See disconnectedCallback for the
    // actual cleanup point.
  }

  #watchFreshness(provenance: DriveProvenance, freshness: Promise<Freshness>): void {
    this.#freshnessNotice.watch(freshness, {
      isDirty: () => !(this.#mounted?.undoRedo.isClean() ?? true),
      download: () => this.#downloadLatest(provenance),
      onGone: () => void forgetRecentPlan(provenance.id),
    });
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
      const view = openGardenView(this.#gardenEl, home);
      this.#gardenView = view;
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
      this.#gardenMessageEl.textContent = `Garden view failed: ${message}`;
    }
  }

  #closeGardenView(): void {
    this.#gardenVisit++;
    this.#gardenView?.dispose();
    this.#gardenView = null;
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
