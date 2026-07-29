# Save is an explicit, always-visible button; a conflict blocks overwrite and never merges; a successful save becomes the new baseline

This ADR covers the save *UI* and its semantics, layered on top of the Drive
write-back mechanism in [ADR-0011](./0011-drive-write-back-uses-existing-scope-and-homerecorder.md).
It adds no new editing operations — it only makes the edits already possible
today (dragging items, the object-inspector dialog — see
[ADR-0001](./0001-scratch-edits-are-ephemeral.md) and
[ADR-0002](./0002-object-inspector-reuses-vendor-modify-controllers.md)) persistable.
Adding/removing furniture, walls or rooms is a separate, later decision.
**Resolved by [ADR-0013](./0013-editing-ui-stays-modify-only.md):** not for
now — editing stays modify-only.

## Decisions

- **Explicit Save, not autosave.** A toolbar button, always visible, disabled
  until the "modified" indicator ADR-0001 already tracks is active. Tapping
  it is the only action that ever writes to Drive — no confirmation dialog on
  top of the tap itself. This mirrors the object inspector's plain **Apply**
  (never "Save") from ADR-0001: the button already is the deliberate act;
  adding a confirm step would only imply there's something to be careful
  about, the same reasoning ADR-0001 used to reject exit guards.
- **No save affordance at all for local-opened plans.** Per
  [ADR-0011](./0011-drive-write-back-uses-existing-scope-and-homerecorder.md),
  the button doesn't render (or stays permanently disabled with no path to
  enable it) when the current plan wasn't opened from Drive.
- **Conflict detection: re-check `modifiedTime` immediately before upload.**
  The value captured when the plan was loaded is compared against a fresh
  `files.get` metadata call right before the write. A mismatch means the
  Drive file changed since this session opened it.
- **Conflict resolution never silently overwrites and never merges.** On a
  mismatch, the save is blocked and the user must choose one of three
  explicit options:
  - discard this session's edits and reload the latest Drive version;
  - keep the edits by saving them as a **new** Drive file (`files.create`,
    not `files.update`), leaving the original untouched for manual
    reconciliation; or
  - overwrite the Drive file anyway with this session's edits, replacing
    whatever changed there since load.

  Merging two independent edits to a binary/XML `.sh3d` plan isn't realistic
  for a first cut, and a *silent* overwrite is exactly the class of data loss
  [ADR-0001](./0001-scratch-edits-are-ephemeral.md) was written to avoid
  ("this app must not be able to corrupt them"). The third option above isn't
  that: it's a deliberate, per-conflict choice the user makes from the same
  blocking dialog as the other two, with the other person's changes named as
  the cost — never a default, and never reached without the conflict check
  firing first.
- **A successful save becomes the new baseline.** The modified indicator
  clears, and "Revert to file" (ADR-0001's interim escape hatch) now reverts
  to the just-saved state, not the original pre-edit load. This needs only
  the in-memory "clean" reference to advance — not an actual Drive
  re-download — but it must advance, or the modified indicator would lie
  (showing "modified" immediately after a save that just committed that exact
  state) and Revert-after-further-edits would silently discard the last save.
- **Save failures leave in-memory edits untouched.** A network or auth error
  surfaces inline; the user can just retry. Nothing about a failed save
  drops the session's edits.

## Considered options

**Autosave** (periodic or on every committed edit). Rejected: this app
already treats persistence as deliberately absent-by-default (ADR-0001);
making the one thing that touches Drive automatic reintroduces every problem
that ADR was written to avoid — saving mid-edit, saving over an unnoticed
conflict, a flaky connection producing a partial write — each of which would
need its own design decision anyway. An explicit button keeps the user in
control of when scratch edits become real.

**Warn but allow overwrite anyway on conflict, as the *only* choice offered.**
Rejected in that form: a dialog whose one path forward is "overwrite" isn't a
real choice, so it's the same silent-overwrite outcome ADR-0001 argued
against with extra steps in front of it. Offered instead as a third option
*alongside* discard-and-reload and save-as-new, so a user who has verified
the other change doesn't matter (or wants their edit to win) isn't forced to
create a copy just to keep working.

**Block conflict resolution with only "reload latest," no save-as-copy.**
Rejected: it destroys the user's own edits with no way to keep them, which is
a harsher outcome than necessary — a copy is cheap to implement (it's an
upload with no update-precondition) and gives a genuine escape hatch.

## Consequences

- The save button's enabled state, the modified indicator, and Revert-to-file
  all need to share one "clean baseline" reference that a successful save
  advances — this is new shared state; today only the modified indicator
  exists (ADR-0001), and Revert reverts to the single original load.
- The conflict dialog is new UI, distinct from the object inspector's dialogs
  (ADR-0002) and the settings dialog (ADR-0007).
- Follow-on implementation issues will likely need to land in dependency
  order: Drive write-back plumbing ([ADR-0011](./0011-drive-write-back-uses-existing-scope-and-homerecorder.md))
  before a Save button can do anything real, before conflict handling can be
  layered on top.
