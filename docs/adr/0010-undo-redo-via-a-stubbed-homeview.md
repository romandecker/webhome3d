# Undo/redo is driven through a stubbed HomeView, not the UndoManager directly

[ADR-0001](./0001-scratch-edits-are-ephemeral.md) left this open: the engine already
records every edit (drags, object-inspector Apply) into a live `UndoManager` owned by
`HomeController`, but `HomeController.undo()`/`redo()` end by calling `this.getView()`,
which throws today because `WebHome3DViewFactory` never implements `createHomeView`.
Resolved (see [#20](https://github.com/romandecker/webhome3d/issues/20),
[#21](https://github.com/romandecker/webhome3d/issues/21)): `WebHome3DViewFactory` gains
a `createHomeView` implementation returning a minimal `HomeView` whose
`setEnabled`/`setUndoRedoName` feed our own reactive undo/redo state, and our code calls
the vendor's real `controller.undo()`/`controller.redo()` — not `controller`'s private
`undoManager` field directly.

## Considered options

**Drive the `UndoManager` directly** — reach past `HomeController` into its
`undoManager` field (`undo()`/`redo()`/`canUndo()`/`canRedo()`/
`getUndoPresentationName()`) and skip `HomeController.undo()`/`redo()` entirely. Rejected:
it depends on a field TypeScript marks private only by convention (JSweet-transpiled
code, unenforced at runtime — the same category of risk ADR-0002 already flagged for
hand-written ambient types), and it skips the engine's own book-keeping
(`saveUndoLevel`, `home.setModified()`) for no benefit, reintroducing by hand exactly the
state `HomeController.undo()`/`redo()` already compute correctly.

## Consequences

- This is the same shape of decision ADR-0002 made for the object inspector: reuse the
  vendor's own controller rather than bypass it, even though bypassing looks like less
  code up front.
- Implementing `createHomeView` means `HomeController.getView()` can now succeed. This
  does, as a side effect, cause `addListeners()`'s `HomeController$8` listener to start
  firing and `home.isModified()` to start becoming true — something ADR-0001 said never
  happens in this app's shell. This doesn't matter functionally (the scratch-edit
  indicator is driven by `isClean()`/our own listener per #20, not by
  `home.isModified()`), and confirmed harmless — see below.
- **The bigger side effect, found while landing #21: `addListeners()` also registers a
  reactive home-selection listener that this app already triggers constantly (every
  tap-to-select).** That listener's `enableActionsBoundToSelection()` unconditionally
  calls `getFurnitureCatalogController().getView()` and `getFurnitureController().getView()`
  — two `ViewFactory` methods (`createFurnitureCatalogView`/`createFurnitureView`) this
  app never had a reason to implement before, since neither a furniture-catalog browser
  nor a furniture-list table exists in this UI. Both now have no-op stubs (mirroring the
  five no-op views ADR-0002 already added), or every selection after the first
  `getView()` call throws.
- **Ordering matters for when `createHomeView` first runs.** `mountViewer.ts` forces it
  eagerly (so the very first drag/edit is tracked, not just edits after the first
  undo/redo keypress) — but only *after* `getPlanController()`/`getHomeController3D()`
  have both already been constructed, not before. `HomeController3D`'s own constructor
  selects a default camera via `home.setSelectedItems(...)`; if the selection listener
  above is already registered at that point, it calls back into
  `getHomeController3D()` while that same constructor is still running — unbounded
  recursion. Constructing both controllers first, then forcing `getView()`, avoids it.
- Our own undo/redo state (see `undoRedo.ts`) sets `canUndo`/`canRedo` directly from its
  own `UndoableEditSupport` listener, not from `HomeController$8`'s `setEnabled()` calls
  — per ADR-0001's "driven by our own listener" requirement, this app's dirty-tracking
  must not depend on `addListeners()` having run at all, only on `HomeController.undo()`/
  `redo()` being callable once the user actually presses the shortcut.
- Resolves the open question in ADR-0001; that ADR now points here instead of leaving it
  unresolved.
