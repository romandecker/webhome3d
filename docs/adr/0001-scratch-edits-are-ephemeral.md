# Plan edits are ephemeral scratch edits, with no save path

Editing a plan in this app (dragging items, and the object-inspector dialog)
mutates the in-memory `Home` only. There is deliberately no save path — plans
are authored on desktop SweetHome3D and this app must not be able to corrupt
them — so every edit is a **scratch edit**, discarded on reload or on
back-navigation to the picker. The motivating use case (needing to nudge
furniture aside just to get a clean measurement — see
[ADR-0003](./0003-v1-is-a-full-interactive-viewer.md)) is inherently
throwaway work, so ephemerality is the correct semantics here, not a
compromise pending a save feature.

Consequences:

- The viewer shows a passive "modified" indicator once any edit lands. It must
  be driven by our own listener on `HomeController.getUndoableEditSupport()` —
  **not** by `Home.isModified()`. Before [ADR-0010](./0010-undo-redo-via-a-stubbed-homeview.md),
  `Home.isModified()` never became true in our shell at all (it's only set by
  `HomeController$8`, reachable only via `HomeController.getView()`, which
  threw). ADR-0010 makes `getView()` succeed, so `home.isModified()` *can* now
  become true as a side effect — confirmed harmless, since the indicator
  never reads it — but the "driven by our own listener, not `isModified()`"
  rule here still holds and is exactly what `undoRedo.ts` does.
- Exits are **not** guarded. No `beforeunload` prompt, no back-navigation
  interception: `beforeunload` is unreliable on Android Chrome, intercepting
  the back gesture in a one-history-entry app risks trapping the user on the
  viewer screen, and warning about scratch edits would imply they were worth
  keeping and that a save button exists somewhere.
- **No interaction anywhere in the app writes back to Google Drive or to the
  local file.** The object inspector confirms with **Apply**, never "Save", and
  that Apply mutates the in-memory `Home` only. There is no upload path in
  `driveDownload.ts`/`driveBrowser.ts` and none is planned as part of editing;
  adding one is a separate decision that would supersede this ADR. **Resolved
  by [ADR-0011](./0011-drive-write-back-uses-existing-scope-and-homerecorder.md)
  and [ADR-0012](./0012-explicit-save-with-conflict-guard-and-new-baseline.md):**
  Drive-opened plans gain an explicit Save; local-opened plans remain
  scratch-only forever, not just until local save is implemented.
- **"Revert to file" is an interim escape hatch, to be replaced by proper
  undo/redo.** Undo/redo is wanted but out of scope for the first cut, which
  would otherwise leave a mistyped dimension permanent for the session. Revert
  re-loads from the viewer's retained `#objectUrl` and re-mounts, losing
  pan/zoom and selected level. Once undo/redo lands, prefer it: the engine
  already records every edit (drag states *and* the vendor's
  `WallController`/`HomeFurnitureController`) into a live `UndoManager` created
  in the `HomeController` constructor, so both edit paths are already covered
  by one stack. Note that `HomeController.undo()` itself cannot be called —
  it goes through `getView()` — so drive the `UndoManager` directly or stub a
  minimal `HomeView`. **Resolved by
  [ADR-0010](./0010-undo-redo-via-a-stubbed-homeview.md):** stub a minimal
  `HomeView` and call the real `undo()`/`redo()`.
