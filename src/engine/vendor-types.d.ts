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

  export class Level {
    getName(): string;
    isViewable(): boolean;
    getElevation(): number;
    getElevationIndex(): number;
    getBackgroundImage(): BackgroundImage | null;
  }

  export class Wall {
    getXStart(): number;
    getYStart(): number;
    getXEnd(): number;
    getYEnd(): number;
    getLength(): number;
    getThickness(): number;
    getHeight(): number | null;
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
    getName(): string;
    getWidth(): number;
    getDepth(): number;
    getHeight(): number;
  }

  export class HomeDoorOrWindow extends HomePieceOfFurniture {}

  // The five selectable types the object inspector doesn't cover (ADR-0002).
  // Declared here (rather than left as `unknown`) so the selection strip can
  // narrow `Selectable` down to a friendly type name via `instanceof`.
  export class Polyline {}
  export class DimensionLine {}
  export class Label {}
  export class Compass {}
  export class ObserverCamera {}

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

  export class Home {
    getLevels(): Level[];
    getSelectedLevel(): Level;
    setSelectedLevel(level: Level): void;
    getWalls(): Wall[];
    getRooms(): Room[];
    getFurniture(): HomePieceOfFurniture[];
    getName(): string | null;
    getBackgroundImage(): BackgroundImage | null;
    getSelectedItems(): Selectable[];
    addSelectionListener(listener: SelectionListener): void;
  }

  export class HomeController3D {
    getView(): EngineView;
  }

  export class PlanController {
    getView(): EngineView;
    zoom(factor: number): void;
    // Dispatches to modifySelectedFurniture()/modifySelectedWalls()/etc.
    // based on the current single selection's concrete type (see ADR-0002);
    // reused directly by the selection strip's tap handler so it shares the
    // exact gesture double-tap already routes through.
    modifySelectedItem(): void;
  }

  export interface DialogView {
    displayView(parentView: unknown): void;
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
  }
}

declare module "sweethome3dts/HomeRecorder/HomeRecorder" {
  import type { Home } from "sweethome3dts/SweetHome3D";

  export interface HomeLoadObserver {
    homeLoaded: (home: Home) => void;
    homeError?: (error: unknown) => void;
    progression?: (part: unknown, info: string, percentage: number) => void;
  }

  export class HomeRecorder {
    constructor(configuration?: Record<string, unknown>);
    readHome(url: string, observer: HomeLoadObserver): void;
  }
}

declare module "sweethome3dts/Wall3D" {
  // Ambient type kept intentionally loose: our only use of this module is a
  // documented runtime patch (see vendorGlobalCompat.ts) that reassigns an
  // internal static property, not a typed API surface we otherwise call.
  export const Wall3D: unknown;
}

declare module "sweethome3dts/ModelManager" {
  export class ModelManager {
    static getInstance(): ModelManager;
  }
}

declare module "sweethome3dts/URLContent" {
  export class URLContent {
    constructor(url: string);
  }

  export class HomeURLContent extends URLContent {
    constructor(url: string);
  }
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
  }
}
