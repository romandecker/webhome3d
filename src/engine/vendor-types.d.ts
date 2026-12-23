/**
 * Hand-written type boundary for the vendored SweetHome3DTS engine (GPL-2.0-or-later,
 * git submodule at vendor/sweethome3dts). The engine itself ships no type declarations
 * (its model classes are transpiled from Java), so these ambient module declarations
 * describe only the surface our wrapper actually calls. Specifiers match the
 * "sweethome3dts/" Vite alias configured in vite.config.ts.
 */

declare module "sweethome3dts/SweetHome3D" {
  export interface EngineView {
    getHTMLElement(): HTMLElement;
  }

  export class BackgroundImage {
    isVisible(): boolean;
    getXOrigin(): number;
    getYOrigin(): number;
    getScale(): number;
    getImage(): unknown;
  }

  export interface Content {
    getURL(): string;
  }

  export interface HomeTexture {
    getName(): string | null;
    getImage(): Content;
  }

  export interface HomeMaterial {
    getTexture(): HomeTexture | null;
  }

  export interface Baseboard {
    getTexture(): HomeTexture | null;
  }

  export class Level {
    isViewableAndVisible(): boolean;
    getName(): string;
    isViewable(): boolean;
    getElevation(): number;
    getElevationIndex(): number;
    getBackgroundImage(): BackgroundImage | null;
  }

  export class Wall {
    getId(): string;
    // The outline; the first half is the left side.
    getPoints(): [number, number][];
    getLevel(): Level | null;
    getLeftSideTexture(): HomeTexture | null;
    getRightSideTexture(): HomeTexture | null;
    getLeftSideBaseboard(): Baseboard | null;
    getRightSideBaseboard(): Baseboard | null;
    getXStart(): number;
    getYStart(): number;
    getXEnd(): number;
    getYEnd(): number;
    getLength(): number;
    getThickness(): number;
    getHeight(): number | null;
    setHeight(height: number | null): void;
    // Non-null (and non-zero) only for a curved wall — see Wall3D.js.
    getArcExtent(): number | null;
    // True for a wall whose start/end heights differ (a "sloping" wall in
    // the wall inspector's terms) — see Wall3D.js/Room3D.js.
    isTrapezoidal(): boolean;
    getHeightAtEnd(): number | null;
  }

  // Wall's own modify controller (ADR-0002): coupled-field arithmetic
  // (distance-to-end-point <-> end point), inherited-height resolution and
  // undo participation stay its job; our wall inspector only renders the
  // field model built from its getters and calls its setters back. Unlike
  // HomeFurnitureController, WallController exposes no isPropertyEditable —
  // it has no such gate (verified against the vendored source), so the wall
  // field model always shows every field.
  export class WallController {
    getXStart(): number | null;
    setXStart(xStart: number | null): void;
    getYStart(): number | null;
    setYStart(yStart: number | null): void;
    getXEnd(): number | null;
    setXEnd(xEnd: number | null): void;
    getYEnd(): number | null;
    setYEnd(yEnd: number | null): void;
    getDistanceToEndPoint(): number | null;
    setDistanceToEndPoint(distanceToEndPoint: number | null, updateEndPoint?: boolean): void;
    getThickness(): number | null;
    setThickness(thickness: number | null): void;
    // Null only for a mixed multi-wall selection; a single selected wall
    // always resolves to one of the two shapes (see WallController's
    // updateProperties()).
    getShape(): WallController.WallShape | null;
    setShape(shape: WallController.WallShape): void;
    getRectangularWallHeight(): number | null;
    setRectangularWallHeight(height: number | null): void;
    getSlopingWallHeightAtStart(): number | null;
    setSlopingWallHeightAtStart(height: number | null): void;
    getSlopingWallHeightAtEnd(): number | null;
    setSlopingWallHeightAtEnd(height: number | null): void;
    // Degrees, unlike Wall.getArcExtent()/setArcExtent() which are radians.
    // Resolves to 0 (not null) for a single selected wall with no arc.
    getArcExtentInDegrees(): number | null;
    setArcExtentInDegrees(arcExtentInDegrees: number | null): void;
    modifyWalls(): void;
  }

  export namespace WallController {
    enum WallShape {
      RECTANGULAR_WALL,
      SLOPING_WALL,
    }
  }

  export class Room {
    getId(): string;
    isFloorVisible(): boolean;
    getFloorColor(): number | null;
    isCeilingFlat(): boolean;
    getLevel(): Level | null;
    getFloorTexture(): HomeTexture | null;
    getCeilingTexture(): HomeTexture | null;
    getName(): string | null;
    getArea(): number;
    // [x, y] pairs; deep-copied by the engine on every call.
    getPoints(): [number, number][];
    getPointCount(): number;
    // [minX, minY] / [maxX, maxY] — an issue #14 seam: RoomController exposes
    // no geometry at all (verified against the vendored source), so bounding
    // box and perimeter are read from the raw Room model directly instead.
    getBoundsMinimumCoordinates(): [number, number];
    getBoundsMaximumCoordinates(): [number, number];
  }

  // Room's own modify controller (ADR-0002): unlike WallController, this
  // exposes only name, area visibility and appearance (colours/textures) —
  // no coordinates or dimensions at all. Room geometry is inherent to the
  // engine's design, not a gap in this declaration, so the room inspector
  // reads it from Room directly (see dimensions.ts's getRoomDimensions) and
  // only calls this controller for the one field it does own: name.
  export class RoomController {
    getName(): string | null;
    setName(name: string | null): void;
    modifyRooms(): void;
  }

  export class HomePieceOfFurniture {
    getId(): string;
    getCatalogId(): string | null;
    getLevel(): Level | null;
    isVisible(): boolean;
    getModel(): Content;
    getTexture(): HomeTexture | null;
    getModelMaterials(): (HomeMaterial | null)[] | null;
    getName(): string;
    getX(): number;
    getY(): number;
    // Radians, clockwise — see HomePieceOfFurniture.js. Used by the
    // measurement tool's snapping (#27) to resolve the piece's rotated
    // bounding-box corners, not just its axis-aligned width/depth.
    getAngle(): number;
    getWidth(): number;
    getDepth(): number;
    getHeight(): number;
    // The plan footprint's width/depth (after any pitch/roll tilt is
    // accounted for) — what getShape() itself actually builds its plan
    // rectangle from (SweetHome3D.ts's HomePieceOfFurniture.getShape()),
    // not getWidth()/getDepth(), which can diverge from it for a tilted
    // piece. The measurement tool's snapping (#27) matches getShape()'s own
    // notion of the piece's bounding-box corners by using these instead.
    getWidthInPlan(): number;
    getDepthInPlan(): number;
    getElevation(): number;
  }

  export class HomeDoorOrWindow extends HomePieceOfFurniture {}

  export class HomeFurnitureGroup extends HomePieceOfFurniture {
    getFurniture(): HomePieceOfFurniture[];
  }

  // The five selectable types the object inspector doesn't cover (ADR-0002).
  // Declared here (rather than left as `unknown`) so the selection strip can
  // narrow `Selectable` down to a friendly type name via `instanceof`.
  export class Polyline {}
  export class DimensionLine {}
  export class Label {}
  export class Compass {}
  // Opaque: compared only by identity against Home#getTopCamera()/
  // getObserverCamera() to tell which camera is currently active (#3).
  export class Camera {}
  export class ObserverCamera extends Camera {}

  // Opaque: home selection is heterogeneous across every selectable type
  // above — narrow it via `instanceof`, never by reading properties off it
  // directly.
  export type Selectable = object;

  export interface SelectionEvent {
    getSelectedItems(): Selectable[];
  }

  export interface SelectionListener {
    selectionChanged(event: SelectionEvent): void;
  }

  export interface SaxAttributes {
    getLength(): number;
    getQName(index: number): string;
    getValue(index: number): string;
  }

  // Declared only for the parser fix in vendorGlobalCompat.ts.
  export class HomeXMLHandler {
    attributes: Record<string, string>[];
    startElement(uri: string, localName: string, name: string, attributes: SaxAttributes): void;
  }

  export class Home {
    getWallHeight(): number;
    getCompass(): {
      getNorthDirection(): number;
      /** Radians. */
      getLatitude(): number;
      /** Radians. */
      getLongitude(): number;
      getTimeZone(): string;
    };
    getProperty(name: string): string | null;
    setProperty(name: string, value: string | null): void;
    getLevels(): Level[];
    getSelectedLevel(): Level;
    setSelectedLevel(level: Level): void;
    getWalls(): Wall[];
    getRooms(): Room[];
    getFurniture(): HomePieceOfFurniture[];
    getDimensionLines(): DimensionLine[];
    deletePieceOfFurniture(piece: HomePieceOfFurniture): void;
    getName(): string | null;
    getBackgroundImage(): BackgroundImage | null;
    getSelectedItems(): Selectable[];
    setSelectedItems(items: Selectable[]): void;
    addSelectionListener(listener: SelectionListener): void;
    // Identity-compared against getTopCamera() to tell which camera is
    // active (#3) — the file's own saved camera is the source of truth on
    // load, not a forced default.
    getCamera(): Camera;
    getTopCamera(): Camera;
  }

  export class HomeController3D {
    getView(): EngineView;
    // Swaps home.setCamera() to the top/observer camera, resuming that
    // camera's own last-saved position/orientation (#3).
    viewFromTop(): void;
    viewFromObserver(): void;
  }

  export class PlanController {
    getView(): EngineView;
    // A no-op unless the controller's current state overrides it with a
    // real implementation (PlanController.ControllerState.zoom's base is a
    // no-op; AbstractModeChangeState.zoom and PanningState.zoom in
    // vendor/sweethome3dts/src/SweetHome3D.ts are the two that actually call
    // setScale()) — callers driving zoom programmatically (touch pinch,
    // trackpad) must first call escape() to guarantee landing back in a
    // zoom-capable state (see attachPinchZoomFix in mountViewer.ts).
    zoom(factor: number): void;
    // Dispatches to modifySelectedFurniture()/modifySelectedWalls()/etc.
    // based on the current single selection's concrete type (see ADR-0002);
    // reused directly by the selection strip's tap handler so it shares the
    // exact gesture double-tap already routes through.
    modifySelectedItem(): void;
    // Hit-tests a model-space point against the plan's selectable items
    // (walls/rooms/furniture/dimension lines/etc.) — see
    // SweetHome3D.ts's PlanController.getSelectableItemAt().
    getSelectableItemAt(x: number, y: number): Selectable | null;
    getMode(): PlanController.Mode;
    setMode(mode: PlanController.Mode): void;
    // Cancels whatever modification/drag the current state has in progress
    // and returns to the default SelectionState (see e.g.
    // SelectionMoveState.escape() in SweetHome3D.ts) — the vendor's own
    // touch handling already relies on this to recover when a second finger
    // arrives mid-gesture.
    escape(): void;
  }

  export namespace PlanController {
    class Mode {
      private constructor();
    }
    namespace Mode {
      // JSweet-transpiled lazy statics: the plain PlanController.Mode.PANNING
      // property is left undefined until one of these accessors runs for the
      // first time anywhere in the app (see AbstractModeChangeState.setMode's
      // own internal comparisons, which call these, not the bare property).
      // Our minimal app never builds the vendor's full menu/toolbar UI, which
      // is what triggers this initialization in the vendor's own reference
      // app — so these must be called explicitly instead of reading the
      // static fields directly.
      function SELECTION_$LI$(): PlanController.Mode;
      function PANNING_$LI$(): PlanController.Mode;
    }
  }

  export interface DialogView {
    displayView(parentView: unknown): void;
  }

  // setEnabled()/setUndoRedoName() are the only two calls this app's own
  // undo/redo state (see undoRedo.ts) actually reads (per ADR-0010). But
  // HomeController.getView() also unconditionally runs
  // enableDefaultActions() on its first call (which additionally calls
  // setActionEnabled()/setTransferEnabled()), and its addListeners()
  // registers reactive listeners — e.g. on every home selection change, the
  // same event our own selection strip already listens for — that call
  // setEnabled() with dozens of unrelated ActionTypes and occasionally these
  // other methods too. None of that is reachable from this app's UI (no
  // menus, wizards, or dialogs for save/export/print/etc.), but the stub
  // still needs every method to exist so those internal calls don't throw —
  // hence the loosely-typed catch-all below.
  export interface HomeView {
    setEnabled(actionType: HomeView.ActionType, enabled: boolean): void;
    setUndoRedoName(undoText: string | null, redoText: string | null): void;
    attachView(...args: unknown[]): unknown;
    confirmDeleteCatalogSelection(...args: unknown[]): unknown;
    confirmExit(...args: unknown[]): unknown;
    confirmOpenDamagedHome(...args: unknown[]): unknown;
    confirmReplaceFurnitureLibrary(...args: unknown[]): unknown;
    confirmReplaceLanguageLibrary(...args: unknown[]): unknown;
    confirmReplacePlugin(...args: unknown[]): unknown;
    confirmReplaceTexturesLibrary(...args: unknown[]): unknown;
    confirmSave(...args: unknown[]): unknown;
    confirmSaveNewerHome(...args: unknown[]): unknown;
    detachView(...args: unknown[]): unknown;
    exportToCSV(...args: unknown[]): unknown;
    exportToOBJ(...args: unknown[]): unknown;
    exportToSVG(...args: unknown[]): unknown;
    getClipboardItems(...args: unknown[]): unknown;
    invokeLater(...args: unknown[]): unknown;
    isClipboardEmpty(...args: unknown[]): unknown;
    printToPDF(...args: unknown[]): unknown;
    setActionEnabled(...args: unknown[]): unknown;
    setTransferEnabled(...args: unknown[]): unknown;
    showAboutDialog(...args: unknown[]): unknown;
    showActionTipMessage(...args: unknown[]): unknown;
    showDeletedCamerasDialog(...args: unknown[]): unknown;
    showError(...args: unknown[]): unknown;
    showExportToCSVDialog(...args: unknown[]): unknown;
    showExportToOBJDialog(...args: unknown[]): unknown;
    showExportToSVGDialog(...args: unknown[]): unknown;
    showImportFurnitureLibraryDialog(...args: unknown[]): unknown;
    showImportLanguageLibraryDialog(...args: unknown[]): unknown;
    showImportTexturesLibraryDialog(...args: unknown[]): unknown;
    showMessage(...args: unknown[]): unknown;
    showNewHomeFromExampleDialog(...args: unknown[]): unknown;
    showOpenDialog(...args: unknown[]): unknown;
    showPrintDialog(...args: unknown[]): unknown;
    showPrintToPDFDialog(...args: unknown[]): unknown;
    showSaveDialog(...args: unknown[]): unknown;
    showStoreCameraDialog(...args: unknown[]): unknown;
    showUpdatesMessage(...args: unknown[]): unknown;
  }

  // Ambient/type-only, like WallController.WallShape above: the real numeric
  // enum (with ~150 members) lives in the vendored engine and is what
  // actually flows through at runtime via the "sweethome3dts/" alias; only
  // UNDO/REDO are ever compared by identity here, so only those two are
  // declared.
  export namespace HomeView {
    enum ActionType {
      UNDO,
      REDO,
    }
  }

  // Minimal surface of the vendored @flyskypie/j4ts-swingundo package's
  // javax.swing.event.UndoableEditListener / javax.swing.undo.UndoableEditSupport
  // (a straight Swing port) — declared narrowly here rather than pulling in
  // that package's full ambient global namespace.
  export interface UndoableEditListener {
    undoableEditHappened(event: unknown): void;
  }

  export interface UndoableEditSupport {
    addUndoableEditListener(listener: UndoableEditListener): void;
  }

  // Furniture's own modify controller (ADR-0002): our view factory renders
  // the form, but this stays in charge of reading properties off the
  // selection and applying changes (coupled-field arithmetic, undo
  // participation, isPropertyEditable's editability matrix). Only the
  // surface our furniture inspector actually calls is declared here.
  export class HomeFurnitureController {
    getName(): string | null;
    setName(name: string | null): void;
    getX(): number | null;
    setX(x: number | null): void;
    getY(): number | null;
    setY(y: number | null): void;
    getElevation(): number | null;
    setElevation(elevation: number | null): void;
    getAngleInDegrees(): number | null;
    setAngleInDegrees(angleInDegrees: number | null): void;
    getWidth(): number | null;
    setWidth(width: number | null): void;
    getDepth(): number | null;
    setDepth(depth: number | null): void;
    getHeight(): number | null;
    setHeight(height: number | null): void;
    isProportional(): boolean;
    setProportional(proportional: boolean): void;
    isResizable(): boolean;
    isPropertyEditable(property: string): boolean;
    modifyFurniture(): void;
  }

  export interface ViewFactory {
    // Neither is ever displayed by this app (no furniture-catalog browser or
    // furniture-list table UI exists here) — but implementing createHomeView
    // (see below) makes HomeController.getView() succeed, which unlocks its
    // addListeners()'s home selection listener, which reaches
    // enableActionsBoundToSelection(), which unconditionally calls
    // getFurnitureCatalogController().getView() and getFurnitureController().getView()
    // on every future home selection change (identity-compared against
    // focusedView, never invoked) — this app already changes home selection
    // constantly (tap-to-select), so both must return *something* or every
    // selection after the first undo/redo throws. See ADR-0010's
    // "worth a sanity check once #21 lands" note — this is that check.
    createFurnitureCatalogView(
      catalog: unknown,
      preferences: unknown,
      controller: unknown,
    ): EngineView;
    createFurnitureView(
      home: Home,
      preferences: unknown,
      controller: unknown,
    ): EngineView;
    createPlanView(
      home: Home,
      preferences: unknown,
      controller: PlanController,
    ): EngineView;
    createView3D(
      home: Home,
      preferences: unknown,
      controller: HomeController3D,
    ): EngineView;
    createHomeFurnitureView(
      preferences: unknown,
      controller: HomeFurnitureController,
    ): DialogView;
    createWallView(preferences: unknown, controller: WallController): DialogView;
    createRoomView(preferences: unknown, controller: RoomController): DialogView;
    // Selectable types the object inspector doesn't cover (see ADR-0002):
    // modifySelectedItem() dispatches to these unconditionally, so leaving
    // them unimplemented throws on double-tapping any of these five types.
    createPolylineView(preferences: unknown, controller: unknown): DialogView;
    createDimensionLineView(
      modification: boolean,
      preferences: unknown,
      controller: unknown,
    ): DialogView;
    createLabelView(
      modification: boolean,
      preferences: unknown,
      controller: unknown,
    ): DialogView;
    createCompassView(preferences: unknown, controller: unknown): DialogView;
    createObserverCameraView(
      preferences: unknown,
      controller: unknown,
    ): DialogView;
    // Lazily invoked by HomeController.getView() the first time it's called
    // (see ADR-0010) — until this is implemented, HomeController.undo()/
    // redo() throw, since both call getView() unconditionally.
    createHomeView(
      home: Home,
      preferences: unknown,
      controller: HomeController,
    ): HomeView;
  }

  export class HomeController {
    constructor(
      home: Home,
      application: unknown,
      preferences: unknown,
      viewFactory: ViewFactory,
      contentManager: unknown,
    );
    getPlanController(): PlanController;
    getHomeController3D(): HomeController3D;
    // Forces the lazy ViewFactory.createHomeView() call (see mountViewer.ts)
    // and registers the vendor's own UndoableEditSupport listener that keeps
    // undo/redo enablement current after every future edit.
    getView(): HomeView;
    getUndoableEditSupport(): UndoableEditSupport;
    // Both throw today unless createHomeView is implemented (see ADR-0001,
    // ADR-0010): each ends by calling getView().setEnabled(...)/
    // setUndoRedoName(...) to report the new undo/redo state.
    undo(): void;
    redo(): void;
  }
}

declare module "sweethome3dts/HomeRecorder/HomeRecorder" {
  import type { Home } from "sweethome3dts/SweetHome3D";

  export interface HomeLoadObserver {
    homeLoaded: (home: Home) => void;
    homeError?: (error: unknown) => void;
    progression?: (part: unknown, info: string, percentage: number) => void;
  }

  export interface HomeSaveObserver {
    homeSaved: (home: Home, data: Blob) => void;
    homeError?: (status: unknown, error: unknown) => void;
  }

  export class HomeRecorder {
    constructor(configuration?: Record<string, unknown>);
    readHome(url: string, observer: HomeLoadObserver): void;
    writeHome(home: Home, homeName: string, observer: HomeSaveObserver): { abort: () => void };
  }
}

declare module "sweethome3dts/Wall3D" {
  import type { Home, Wall } from "sweethome3dts/SweetHome3D";
  import type { Group3D } from "sweethome3dts/scene3d";
  export class Wall3D extends Group3D {
    constructor(wall: Wall, home: Home, preferences: null, waitForLoading: boolean);
  }
}

declare module "sweethome3dts/Room3D" {
  import type { Home, Room } from "sweethome3dts/SweetHome3D";
  import type { Group3D } from "sweethome3dts/scene3d";
  export class Room3D extends Group3D {
    constructor(
      room: Room,
      home: Home,
      preferences: null,
      ignoreCeilingPart: boolean,
      waitForLoading: boolean,
    );
    getUserData(): Room;
  }
}

declare module "sweethome3dts/HomePieceOfFurniture3D" {
  import type { Home, HomePieceOfFurniture } from "sweethome3dts/SweetHome3D";
  import type { Group3D } from "sweethome3dts/scene3d";
  export class HomePieceOfFurniture3D extends Group3D {
    constructor(
      piece: HomePieceOfFurniture,
      home: Home,
      preferences: null,
      waitForLoading: boolean,
    );
  }
}

declare module "sweethome3dts/ModelManager" {
  import type { Content } from "sweethome3dts/SweetHome3D";
  import type { Node3D } from "sweethome3dts/scene3d";
  import type { URLContent } from "sweethome3dts/URLContent";
  export class ModelManager {
    static getInstance(): ModelManager;
    // Reads the model without the cache of loadModel. The tests use it.
    load(
      content: URLContent,
      synchronous: boolean,
      observer: {
        modelLoaded(model: Node3D): void;
        modelError(error: unknown): void;
        progression(): void;
      },
    ): void;
    // The cache of loaded models, keyed by content URL.
    loadedModelNodes: Record<string, unknown>;
    loadModel(
      content: Content,
      synchronous: boolean,
      observer: { modelUpdated(): void; modelError(): void },
    ): void;
  }
}

declare module "sweethome3dts/TextureManager" {
  import type { Content } from "sweethome3dts/SweetHome3D";
  export class TextureManager {
    static getInstance(): TextureManager;
    loadTexture(
      content: Content,
      angle: number,
      synchronous: boolean,
      observer: { textureUpdated(): void; textureError(): void },
    ): void;
  }
}

// The engine's Java3D-like scene graph. The classes are also constructible,
// which the converter's tests use.
declare module "sweethome3dts/scene3d" {
  import type { mat3, mat4, vec2, vec3 } from "gl-matrix";

  export class Node3D {}

  export class Group3D extends Node3D {
    addChild(child: Node3D): void;
    getChildren(): Node3D[];
  }

  export class TransformGroup3D extends Group3D {
    constructor(transform?: mat4);
    getTransform(out: mat4): void;
  }

  export class SharedGroup3D extends Group3D {}

  export class Link3D extends Node3D {
    constructor(sharedGroup: SharedGroup3D);
    getSharedGroup(): SharedGroup3D;
  }

  export class Shape3D extends Node3D {
    addGeometry(geometry: IndexedTriangleArray3D): void;
    getGeometries(): object[];
    getAppearance(): Appearance3D | null;
    setAppearance(appearance: Appearance3D): void;
  }

  export interface TextureCoordinatesGeneration {
    planeS: ArrayLike<number>;
    planeT: ArrayLike<number>;
  }

  export class Appearance3D {
    static readonly CULL_NONE: number;
    static readonly CULL_FRONT: number;
    isVisible(): boolean;
    setVisible(visible: boolean): void;
    getDiffuseColor(): vec3 | undefined;
    setDiffuseColor(color: vec3): void;
    getTransparency(): number | undefined;
    setTransparency(transparency: number): void;
    getIllumination(): number | null | undefined;
    getCullFace(): number | undefined;
    setCullFace(cullFace: number): void;
    isBackFaceNormalFlip(): boolean;
    getTextureImage(): any;
    setTextureImage(image: unknown): void;
    getTextureCoordinatesGeneration(): TextureCoordinatesGeneration | null | undefined;
    setTextureCoordinatesGeneration(generation: TextureCoordinatesGeneration): void;
    getTextureTransform(): mat3 | null | undefined;
    setTextureTransform(transform: mat3 | number[]): void;
  }

  export class IndexedTriangleArray3D {
    constructor(
      vertices: vec3[],
      vertexIndices: number[],
      textureCoordinates: vec2[],
      textureCoordinateIndices: number[],
      normals: vec3[],
      normalIndices: number[],
    );
    vertices: vec3[];
    vertexIndices: number[];
    textureCoordinates?: vec2[];
    textureCoordinateIndices?: number[];
    normals?: vec3[];
    normalIndices?: number[];
    hasTextureCoordinates(): boolean;
  }
}

declare module "sweethome3dts/URLContent" {
  export class URLContent {
    constructor(url: string);
  }

  export class HomeURLContent extends URLContent {
    constructor(url: string);
  }

  // The tests replace getZIP, to read a zip from memory.
  export const ZIPTools: {
    getZIP(
      url: string,
      synchronous: boolean,
      observer: { zipReady(zip: unknown): void },
    ): void;
  };
}

declare module "sweethome3dts/LengthUnit" {
  // Mostly opaque: we pass these constants back into
  // UserPreferences.setUnit() without inspecting them, except for the three
  // bounds accessors the furniture inspector needs to reject an edited
  // length outside this unit's own range (all return centimetres — the
  // engine's own internal storage unit — not a value in this LengthUnit's
  // display unit; see LengthUnit.js's CENTIMETER/INCH implementations).
  // getMaximumElevation() is a tenth of getMaximumLength(), not the same
  // bound — the vendor's own furniture dialog uses it specifically for the
  // elevation field, not the general min/max pair.
  export interface LengthUnitValue {
    readonly __lengthUnitBrand: "LengthUnitValue";
    getMinimumLength(): number;
    getMaximumLength(): number;
    getMaximumElevation(): number;
  }

  export const LengthUnit: {
    CENTIMETER: LengthUnitValue;
    INCH: LengthUnitValue;
  };
}

declare module "sweethome3dts/UserPreferences" {
  import type { LengthUnitValue } from "sweethome3dts/LengthUnit";

  export class UserPreferences {
    getRecentHomes(): string[];
    getLengthUnit(): LengthUnitValue;
    setUnit(unit: LengthUnitValue): void;
  }

  export class DefaultUserPreferences extends UserPreferences {
    constructor();
  }
}

declare module "sweethome3dts/PlanComponent" {
  import type {
    Home,
    Level,
    PlanController,
  } from "sweethome3dts/SweetHome3D";
  import type { UserPreferences } from "sweethome3dts/UserPreferences";

  export class PlanComponent {
    constructor(
      containerId: string,
      home: Home,
      preferences: UserPreferences,
      controller: PlanController | null,
    );
    getHTMLElement(): HTMLElement;
    setScale(scale: number): void;
    getScale(): number;
    revalidate(): void;
    repaint(): void;
    moveView(dx: number, dy: number): void;
    convertPixelToLength(pixel: number): number;
    // Absolute point conversion (unlike convertPixelToLength's relative
    // delta): x/y are canvas-relative pixels, i.e. clientX/clientY minus the
    // canvas's own getBoundingClientRect() offset (see PlanComponent.js's own
    // mouse/touch handlers, which compute canvasX/canvasY the same way).
    convertXPixelToModel(x: number): number;
    convertYPixelToModel(y: number): number;
    // Inverse of the above — used both to reproject already-confirmed
    // measurement points back to canvas-relative pixels every animation
    // frame (so a completed measurement's drawn line keeps tracking further
    // pan/zoom, see measurementModel.ts) and by attachPinchZoomFix's own
    // gesture math in mountViewer.ts.
    convertXModelToPixel(x: number): number;
    convertYModelToPixel(y: number): number;
    // Screen-absolute variants of the above (adds the canvas's own
    // getBoundingClientRect() offset) — see PlanComponent.js. Used to turn a
    // model-space point into clientX/clientY coordinates for synthetic touch
    // events dispatched from outside the component (e2e/helpers.ts).
    convertXModelToScreen(x: number): number;
    convertYModelToScreen(y: number): number;
    // Hides the vendor's own long-touch ("hold to simulate Shift") visual
    // feedback and clears its own pending animation post-task — see
    // attachPinchZoomFix in mountViewer.ts for why this needs to be called
    // explicitly. Args are accepted but unused by the implementation.
    stopLongTouchAnimation(x?: number, y?: number): void;

    // Internal members below are not part of the engine's public API — they
    // exist here only because backgroundImageOverride.ts fully replaces
    // paintBackgroundImage() (see that file's top comment for why) and needs
    // to call back into the same private-ish helpers the original
    // implementation used.
    readonly home: Home;
    backgroundImageCache: unknown;
    readBackgroundImage(imageContent: unknown): unknown;
    setTransparency(g2D: unknown, alpha: number): unknown;
    paintBackgroundImage(
      g2D: unknown,
      level: Level | null,
      paintMode: unknown,
    ): boolean;

    // Also internal: planPanning.ts overrides or calls these.
    readonly canvas: HTMLCanvasElement;
    /** Missing if the component draws into an existing canvas. */
    readonly scrollPane?: HTMLElement;
    getInsets(): { top: number; bottom: number; left: number; right: number };
    validate(): void;
    getPlanBounds(): { getMinX(): number; getMinY(): number; getMaxX(): number; getMaxY(): number };
    paintGrid(g2D: unknown, gridScale: number): void;
    paintGridLines(
      g2D: unknown,
      gridScale: number,
      xMin: number,
      xMax: number,
      yMin: number,
      yMax: number,
      gridSize: number,
      mainGridSize: number,
    ): void;
    getGridSize(gridScale: number): number;
    getMainGridSize(gridScale: number): number;
  }
}

declare module "sweethome3dts/HomeComponent3D" {
  import type {
    Home,
    HomeController3D,
  } from "sweethome3dts/SweetHome3D";
  import type { UserPreferences } from "sweethome3dts/UserPreferences";

  export class HomeComponent3D {
    constructor(
      containerId: string,
      home: Home,
      preferences: UserPreferences,
      object3dFactory: unknown,
      controller: HomeController3D | null,
    );
    getHTMLElement(): HTMLElement;
    dispose(): void;
    updateViewPlatformTransform(camera: unknown, updateWithAnimation: boolean): void;
  }
}

// JSZip 2, the version that the engine uses. It has no types. The tests
// and the garden conversion script use it directly.
declare module "jszip" {
  interface ZipEntry {
    asText(): string;
    asNodeBuffer(): Buffer;
  }
  export default class JSZip {
    constructor(data?: Buffer);
    files: Record<string, ZipEntry>;
    file(name: string): ZipEntry | null;
    file(
      name: string,
      content: Buffer | string,
      options?: { binary?: boolean; base64?: boolean },
    ): this;
    remove(name: string): this;
    generate(options: { type: "uint8array" }): Uint8Array;
    generate(options: { type: "nodebuffer"; compression: "DEFLATE" }): Buffer;
  }
}
