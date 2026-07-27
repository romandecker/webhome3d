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
  may, as a side effect, cause `addListeners()`'s `HomeController$8` listener to start
  firing and `home.isModified()` to start becoming true — something ADR-0001 said never
  happens in this app's shell. This shouldn't matter functionally (the scratch-edit
  indicator is driven by `isClean()`/our own listener per #20, not by
  `home.isModified()`), but is worth a sanity check once #21 lands.
- Resolves the open question in ADR-0001; that ADR now points here instead of leaving it
  unresolved.
