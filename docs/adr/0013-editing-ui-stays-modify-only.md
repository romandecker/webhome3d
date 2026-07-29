# Editing UI stays modify-only; adding/removing structure is deferred, not decided against

This app's editing surface (dragging items, the object-inspector dialog — see
[ADR-0001](./0001-scratch-edits-are-ephemeral.md) and
[ADR-0002](./0002-object-inspector-reuses-vendor-modify-controllers.md)) covers
only *modifying* existing walls, rooms and furniture. The remaining open
question from issue #9 was whether to also build UI for *adding or removing*
walls, rooms or furniture —
[ADR-0012](./0012-explicit-save-with-conflict-guard-and-new-baseline.md)
deliberately deferred it: "Adding/removing furniture, walls or rooms is a
separate, later decision."

## Decision

No add/remove UI for furniture, walls, or rooms, for now. This app's purpose
(`CONTEXT.md`) is checking a plan authored on desktop SweetHome3D while on the
go, not authoring or replacing the desktop app. Adding/removing structure is
authoring, not checking; desktop SweetHome3D already does that well, and
duplicating it here isn't this app's job.

This is a scope decision, not an architectural one — nothing about the
current editing model (ADR-0001, ADR-0002,
[ADR-0010](./0010-undo-redo-via-a-stubbed-homeview.md), scratch edits plus
explicit Save from
[ADR-0011](./0011-drive-write-back-uses-existing-scope-and-homerecorder.md)/ADR-0012)
rules add/remove out technically. If a real need for on-the-go authoring shows
up later, this can be revisited. No placeholder issue is kept for that
deliberately: a future issue opened against an actual use case will be better
scoped than one written speculatively today.

## Consequences

- Issue #9 is closed by this decision, not implemented.
- ADR-0012's "separate, later decision" is resolved — as "not now" — by this
  ADR.
- The object inspector (ADR-0002) remains the entire editing surface: modify
  only, never add or remove.
