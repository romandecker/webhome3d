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

  export class Room {
    getName(): string | null;
    getArea(): number;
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
  }

  export interface DialogView {
    displayView(parentView: unknown): void;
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
  // Opaque: we only ever pass these constants back into
  // UserPreferences.setUnit(), never inspect their internals.
  export interface LengthUnitValue {
    readonly __lengthUnitBrand: "LengthUnitValue";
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
