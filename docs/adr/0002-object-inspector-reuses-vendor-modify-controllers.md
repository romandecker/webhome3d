# The object inspector is driven by the vendor's own modify controllers

The plan view's object inspector (inspect/edit a wall, room or piece of
furniture) is implemented as mobile `DialogView`s returned from new
`createWallView` / `createRoomView` / `createHomeFurnitureView` methods on our
`WebHome3DViewFactory`. The vendored `WallController`, `RoomController` and
`HomeFurnitureController` stay in charge of reading properties off the
selection and applying changes; our code only renders the form. We deliberately
do **not** read and write the model directly (`wall.setXStart(...)` etc.), even
though that would avoid binding to JSweet-transpiled internals.

## Considered options

**Bypass the engine** — own the gesture wiring and write the model directly.
Rejected for four reasons:

1. **The wall dialog's fields are coupled and that logic already exists.**
   `X/Y start`, `X/Y end` *and* `distance between end points` are four inputs
   over two degrees of freedom: a new distance must move the end point along
   the wall's existing angle, and moving an end point must recompute the
   distance. `WallController` implements this. Reimplementing it produces
   silently wrong geometry, not exceptions.
2. **Undo participation.** Controllers post proper undoable edits to the same
   `UndoableEditSupport` that `PlanController`'s drag states post to, so the
   deferred undo/redo feature (see
   [ADR-0001](./0001-scratch-edits-are-ephemeral.md)) covers dialog edits and
   drag edits with one stack and no special-casing. Direct model writes post
   nothing, which would mean drags are undoable and typed edits are not.
3. **`isPropertyEditable(...)`** tells us which fields to hide for furniture
   groups and doors/windows, instead of us hand-maintaining that matrix.
4. **It reuses the gesture the engine already routes.** `PlanController`'s
   selection state already dispatches `clickCount === 2` to
   `modifySelectedItem()`, and `PlanComponent` already synthesises
   `clickCount = 2` from a double *tap*.

## Consequences

- **Double-tap is currently a latent crash, and this fixes it.**
  `modifySelectedItem()` dispatches to eight types; every branch ends in a
  `viewFactory.create*View` call that `WebHome3DViewFactory` does not
  implement, so double-tapping any selected item throws today.
- **Types not covered by the inspector must be given no-op views**, not left
  unimplemented: `createPolylineView`, `createDimensionLineView`,
  `createLabelView`, `createCompassView`, `createObserverCameraView`. Their
  `displayView()` does nothing. `fixtures/sample.sh3d` contains 13 dimension
  lines, 2 labels, a compass and 5 observer cameras, so these branches are
  reachable in a real plan.
- **`vendor-types.d.ts` grows three controller surfaces**, hand-written against
  transpiled code that TypeScript cannot check for us. This has bitten us
  before (`createView3D` vs `create3DView`). Mitigation: the Playwright check
  must actually open each of the three dialogs, so a wrong method or property
  name fails CI rather than failing on a phone.
- **Rooms keep a seam.** `RoomController` exposes only name, area visibility
  and colours/textures — no geometry at all — so room area, perimeter and
  bounding box are computed from the `Room` model directly. This is inherent to
  the engine, not a consequence of this decision.
- Constructing these controllers is safe without any texture-related view:
  `TextureChoiceController` and `BaseboardChoiceController` only store
  references at construction, and the vendor controllers create them lazily in
  getters we never call.
