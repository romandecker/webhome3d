import "./vendorGlobalCompat.js";
import { DefaultUserPreferences } from "sweethome3dts/UserPreferences";
import type { UserPreferences } from "sweethome3dts/UserPreferences";
import { LengthUnit } from "sweethome3dts/LengthUnit";
import {
  HomeController,
  PlanController,
  type Home,
} from "sweethome3dts/SweetHome3D";
import type { PlanComponent } from "sweethome3dts/PlanComponent";
import type { HomeComponent3D } from "sweethome3dts/HomeComponent3D";
import {
  WebHome3DViewFactory,
  type OpenFurnitureInspector,
  type OpenRoomInspector,
  type OpenWallInspector,
} from "./viewFactory.js";
import { startAtPlanCorner } from "./planPanning.js";
import {
  setBackgroundImageDisplaySettings,
  type BackgroundImageDisplaySettings,
} from "./backgroundImageOverride.js";
import type { UnitSystem } from "./dimensions.js";
import type { UndoRedoController } from "./undoRedo.js";

export interface MountedViewer {
  home: Home;
  controller: HomeController;
  preferences: UserPreferences;
  planView: PlanComponent;
  planElement: HTMLElement;
  view3DElement: HTMLElement;
  undoRedo: UndoRedoController;
}

export interface InitialViewerSettings {
  unit: UnitSystem;
  backgroundImage: BackgroundImageDisplaySettings;
}

/**
 * Mounts the 2D plan and 3D views for an already-loaded Home into the given
 * container ids. Uses the real editing-capable HomeController/PlanController
 * stack (selection + pan/zoom are inseparable from it in this engine) so
 * that read-only viewing today shares the exact object graph a future
 * editing feature would drive — no separate "viewer-only" controller exists.
 */
export function mountViewer(
  home: Home,
  planContainerId: string,
  view3DContainerId: string,
  settings: InitialViewerSettings,
  openFurnitureInspector: OpenFurnitureInspector,
  openWallInspector: OpenWallInspector,
  openRoomInspector: OpenRoomInspector,
): MountedViewer {
  const preferences = new DefaultUserPreferences();
  applyUnit(preferences, settings.unit);
  setBackgroundImageDisplaySettings(settings.backgroundImage);

  const viewFactory = new WebHome3DViewFactory(
    planContainerId,
    view3DContainerId,
    openFurnitureInspector,
    openWallInspector,
    openRoomInspector,
  );
  const controller = new HomeController(
    home,
    null,
    preferences,
    viewFactory,
    null,
  );

  const planController = controller.getPlanController();
  const planView = planController.getView() as PlanComponent;
  const planElement = planView.getHTMLElement();
  const view3D = controller.getHomeController3D().getView() as unknown as HomeComponent3D;
  const view3DElement = view3D.getHTMLElement();

  disableCameraEasing(view3D);
  // Forces the lazy ViewFactory.createHomeView() call (see ADR-0010) right
  // now, rather than waiting for the first undo/redo keypress — otherwise an
  // edit made before that first keypress would land before our
  // UndoableEditSupport listener is even registered and go untracked. Must
  // run *after* getPlanController()/getHomeController3D() above, not before:
  // getView() registers a home selection listener (HomeController's
  // addListeners()) that reactively calls getHomeController3D() on every
  // selection change — including the one HomeController3D's own constructor
  // triggers internally while first selecting its default camera. Calling
  // getView() before that constructor has returned makes that listener fire
  // mid-construction, and getHomeController3D() re-enters its own
  // still-running constructor, which is unbounded recursion.
  controller.getView();
  const undoRedo = viewFactory.getUndoRedo();

  startAtPlanCorner(planView);
  attachTrackpadGestures(planElement, planController, planView);
  attachPinchZoomFix(planElement, planController, planView);
  // setBackgroundImageDisplaySettings above ran before this PlanComponent
  // existed, so the very first paint needs an explicit nudge — later
  // changes made through this same setter take effect on their own next
  // repaint, but this initial one isn't triggered by anything else.
  planView.repaint();

  return { home, controller, preferences, planView, planElement, view3DElement, undoRedo };
}

/**
 * HomeComponent3D eases every camera property change over a 75ms
 * requestAnimationFrame animation (see
 * vendor/sweethome3dts/src/HomeComponent3D.js's moveCameraWithAnimation) —
 * fine for a single discrete jump, but during a continuous mouse/touch drag
 * it fires on every move event, so each new event restarts the ease toward a
 * target that has already moved again before the previous ease finished.
 * On a fast, steady 60fps desktop that catch-up lag is imperceptible; on
 * devices with less consistent frame delivery (seen on iPad with a
 * moderately large model) the camera visibly lags and stutters behind the
 * drag instead of tracking it. Forcing every update through the
 * non-animated branch makes drag-driven camera moves track 1:1 immediately.
 */
function disableCameraEasing(view3D: HomeComponent3D): void {
  const updateViewPlatformTransform = view3D.updateViewPlatformTransform.bind(view3D);
  view3D.updateViewPlatformTransform = (camera: unknown) =>
    updateViewPlatformTransform(camera, false);
}

/**
 * `DefaultUserPreferences`'s constructor picks CENTIMETER or INCH based on
 * `Locale.getDefault()` (see vendor/sweethome3dts/src/UserPreferences/DefaultUserPreferences.js) —
 * we want metric by default regardless of the browser's locale, with the
 * user able to opt into imperial via settings, so we always set it
 * explicitly afterwards rather than relying on that locale guess.
 */
export function applyUnit(preferences: UserPreferences, unit: UnitSystem): void {
  preferences.setUnit(unit === "imperial" ? LengthUnit.INCH : LengthUnit.CENTIMETER);
}

/**
 * The engine's own wheel handling (PlanComponent's internal
 * mouseWheelMoved, bound directly on the inner <canvas>) is built for a
 * physical mouse wheel plus an explicit modifier key: it collapses
 * deltaX + deltaY into a single scalar applied to one axis only (vertical,
 * unless Shift swaps it to horizontal), and its Mac zoom shortcut checks
 * `metaKey`. Trackpads don't fit that model — a two-finger pan reports real
 * deltaX *and* deltaY simultaneously (so the engine's collapsed scalar only
 * ever pans vertically), and browsers report pinch-to-zoom as a wheel event
 * with a synthesized `ctrlKey: true` regardless of platform or whether a
 * physical Ctrl/Cmd key is held (so the Mac `metaKey` check never fires for
 * it). We intercept in the capture phase — before the event ever reaches
 * the engine's own canvas listener — and fully replace the translate/zoom
 * handling with logic that treats deltaX/deltaY as a real 2D pan (the same
 * two-axis `moveView` call touch drag already uses) and ctrlKey as "this is
 * a pinch, zoom instead."
 */
function attachTrackpadGestures(
  planElement: HTMLElement,
  planController: PlanController,
  planView: PlanComponent,
): void {
  planElement.addEventListener(
    "wheel",
    (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.ctrlKey) {
        // Matches the engine's own sensitivity calibration (PlanComponent.js's
        // mouseWheelMoved divides the raw wheel delta by 4 before applying
        // it as an exponent) — using the raw delta directly makes a single
        // pinch tick zoom by orders of magnitude.
        const wheelRotation = event.deltaY / 4;
        const factor =
          wheelRotation < 0
            ? Math.pow(1.05, -wheelRotation)
            : Math.pow(0.95, wheelRotation);
        planController.zoom(factor);
        return;
      }
      planView.moveView(
        planView.convertPixelToLength(event.deltaX),
        planView.convertPixelToLength(event.deltaY),
      );
    },
    { capture: true, passive: false },
  );
}

/**
 * PlanComponent's own two-finger pinch handling (PlanComponent.js's
 * touchMoved) captures the model point under the pinch midpoint, calls
 * controller.zoom(), then unconditionally resets scrollPane.scrollLeft/Top
 * to 0 before re-deriving the pan needed to keep that point under the
 * fingers — discarding the correctly-centered compensation
 * PlanComponent.setScale() already just applied internally, and rebuilding
 * position from an artificial zeroed-scroll baseline instead. The mismatch
 * this introduces doesn't cancel out; it's reapplied on every touchmove of
 * the pinch, so a slow real pinch (many touchmove events) drifts the zoom
 * anchor toward the top-left corner (observed on iPad — confirmed the drift
 * scales with touchmove count, not with total zoom amount). We intercept
 * two-finger touch events in the capture phase — same pattern as
 * attachTrackpadGestures above — so the vendor's handler never sees them,
 * and redo "zoom, then correct the residual pan" using moveView's plain
 * incremental scroll delta, which never resets to zero.
 *
 * PlanController.zoom() is itself a no-op unless the controller is in
 * PANNING mode (only PlanController.PanningState overrides it with a real
 * setScale() call — see SweetHome3D.ts); the vendor's own touch handler gets
 * this "for free" as a side effect of the single-finger press that
 * typically precedes a second finger landing. Since we intercept as soon as
 * two touches are present, we switch into PANNING mode explicitly and
 * restore whatever mode was active beforehand once the pinch ends.
 */
function attachPinchZoomFix(
  planElement: HTMLElement,
  planController: PlanController,
  planView: PlanComponent,
): void {
  let pinchDistance: number | null = null;
  let anchorModelX = 0;
  let anchorModelY = 0;
  let modeBeforePinch: PlanController.Mode | null = null;

  const midpoint = (t0: Touch, t1: Touch): [number, number] => {
    const rect = planElement.getBoundingClientRect();
    return [(t0.clientX + t1.clientX) / 2 - rect.left, (t0.clientY + t1.clientY) / 2 - rect.top];
  };
  const distance = (t0: Touch, t1: Touch): number => {
    const dx = t0.clientX - t1.clientX;
    const dy = t0.clientY - t1.clientY;
    return Math.sqrt(dx * dx + dy * dy);
  };
  const twoTouches = (touches: TouchList): [Touch, Touch] | null => {
    const t0 = touches.item(0);
    const t1 = touches.item(1);
    return touches.length === 2 && t0 !== null && t1 !== null ? [t0, t1] : null;
  };

  planElement.addEventListener(
    "touchstart",
    (event: TouchEvent) => {
      const touches = twoTouches(event.touches);
      if (!touches) return;
      event.stopPropagation();
      // The lone finger that always lands a moment before the second one
      // already ran the vendor's own touchstart handler (only 2-finger
      // touchstarts are stopped above), which calls pressMouse() and can
      // land the controller in SelectionMoveState — a state whose zoom()
      // and setMode() are both inherited no-ops, so neither works until we
      // escape() back to the default (zoom-capable) SelectionState first.
      // That single finger also armed the vendor's 200ms long-touch timer
      // (PlanComponent.LONG_TOUCH_DELAY) that simulates a Shift press with
      // an on-screen indicator; if the second finger arrives after it's
      // already fired, escape() unwinds whatever it triggered and this
      // clears the leftover visual.
      planController.escape();
      planView.stopLongTouchAnimation();
      modeBeforePinch = planController.getMode();
      planController.setMode(PlanController.Mode.PANNING_$LI$());
      const [x, y] = midpoint(touches[0], touches[1]);
      pinchDistance = distance(touches[0], touches[1]);
      anchorModelX = planView.convertXPixelToModel(x);
      anchorModelY = planView.convertYPixelToModel(y);
    },
    { capture: true },
  );

  planElement.addEventListener(
    "touchmove",
    (event: TouchEvent) => {
      const touches = twoTouches(event.touches);
      if (!touches || pinchDistance === null) return;
      event.preventDefault();
      event.stopPropagation();

      const newDistance = distance(touches[0], touches[1]);
      planController.zoom(newDistance / pinchDistance);
      pinchDistance = newDistance;

      // setScale() (called via zoom() above) already recentred on the
      // viewport's own center — this corrects the residual so the anchor
      // point picked up at touchstart stays under the fingers instead.
      const [x, y] = midpoint(touches[0], touches[1]);
      const deltaX = x - planView.convertXModelToPixel(anchorModelX);
      const deltaY = y - planView.convertYModelToPixel(anchorModelY);
      planView.moveView(
        -planView.convertPixelToLength(deltaX),
        -planView.convertPixelToLength(deltaY),
      );
    },
    { capture: true, passive: false },
  );

  planElement.addEventListener(
    "touchend",
    (event: TouchEvent) => {
      if (event.touches.length < 2 && pinchDistance !== null) {
        pinchDistance = null;
        if (modeBeforePinch !== null) planController.setMode(modeBeforePinch);
        modeBeforePinch = null;
      }
    },
    { capture: true },
  );
}
