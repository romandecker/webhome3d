import { PlanComponent } from "sweethome3dts/PlanComponent";

/**
 * Lets the user pan the 2D plan past all four of its edges. The vendored
 * PlanComponent scrolls a view that is as large as the plan, so the left and
 * top edges of the plan stick to the edges of the screen.
 *
 * The engine already adds `getInsets()` to its view size, its painting and its
 * coordinate conversions, but always returns zeros. Insets of half the screen
 * let each edge of the plan go to the middle of the screen, and no further. So
 * the middle of the screen always stays over the plan, and the user cannot
 * lose it. This also means that a zoom never hits a limit.
 *
 * Applied to the prototype on import, as in backgroundImageOverride.ts: the
 * engine's constructor already uses these methods.
 */
interface Insets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** `PlanComponent.MARGIN`: what the engine leaves free around the plan. */
const ENGINE_MARGIN_CM = 40;

const NO_INSETS: Insets = { top: 0, bottom: 0, left: 0, right: 0 };

/** Changes only in validate(), together with the scroll position. */
const insetsOf = new WeakMap<PlanComponent, Insets>();

PlanComponent.prototype.getInsets = function (this: PlanComponent): Insets {
  return insetsOf.get(this) ?? NO_INSETS;
};

const validate = PlanComponent.prototype.validate;
PlanComponent.prototype.validate = function (this: PlanComponent): void {
  const { scrollPane } = this;
  // A hidden plan has no size. It keeps its insets and its scroll position.
  if (!scrollPane || scrollPane.clientWidth === 0 || scrollPane.clientHeight === 0) {
    validate.call(this);
    return;
  }
  const before = this.getInsets();
  const x = Math.floor(scrollPane.clientWidth / 2);
  const y = Math.floor(scrollPane.clientHeight / 2);
  insetsOf.set(this, { top: y, bottom: y, left: x, right: x });
  validate.call(this);
  // The plan stays in its place on the screen, e.g. when the selection strip opens.
  scrollPane.scrollLeft += x - before.left;
  scrollPane.scrollTop += y - before.top;
};

/**
 * Shows a plan that was just opened as the engine does without insets: with no
 * empty space to its left or above it, and in the corner if all of it fits.
 */
export function startAtPlanCorner(planView: PlanComponent): void {
  const bounds = planView.getPlanBounds();
  const { clientWidth, clientHeight } = planView.canvas;
  /** How far to move, in pixels, for a plan from `start` to `end` on a screen of `size`. */
  const excess = (start: number, end: number, size: number): number =>
    start - Math.min(0, Math.max(start, size - (end - start)));
  const x = excess(
    planView.convertXModelToPixel(bounds.getMinX() - ENGINE_MARGIN_CM),
    planView.convertXModelToPixel(bounds.getMaxX() + ENGINE_MARGIN_CM),
    clientWidth,
  );
  const y = excess(
    planView.convertYModelToPixel(bounds.getMinY() - ENGINE_MARGIN_CM),
    planView.convertYModelToPixel(bounds.getMaxY() + ENGINE_MARGIN_CM),
    clientHeight,
  );
  planView.moveView(planView.convertPixelToLength(x), planView.convertPixelToLength(y));
}

/** The engine starts the grid at the edge of the plan. This one fills the screen. */
PlanComponent.prototype.paintGrid = function (this: PlanComponent, g2D: unknown, gridScale: number): void {
  this.paintGridLines(
    g2D,
    gridScale,
    this.convertXPixelToModel(0),
    this.convertXPixelToModel(this.canvas.clientWidth),
    this.convertYPixelToModel(0),
    this.convertYPixelToModel(this.canvas.clientHeight),
    this.getGridSize(gridScale),
    this.getMainGridSize(gridScale),
  );
};
