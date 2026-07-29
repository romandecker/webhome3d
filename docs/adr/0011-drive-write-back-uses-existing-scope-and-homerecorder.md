# Drive write-back reuses the existing `drive` OAuth scope and the vendor's `HomeRecorder`, and is Drive-only

Plans opened via Google Drive can now be saved back to Drive. Plans opened via
the local `<input type="file">` picker ([ADR-0006](./0006-entry-point-and-app-structure.md))
get no save path at all — local-opened plans remain exactly the scratch-only
experience [ADR-0001](./0001-scratch-edits-are-ephemeral.md) already describes,
permanently, not just until local save is implemented. This ADR only concerns
*where a save request writes to and how the bytes are produced* — the save
button, conflict handling, and baseline semantics are
[ADR-0012](./0012-explicit-save-with-conflict-guard-and-new-baseline.md).

## Considered options

**Also support local-file save**, via the File System Access API
(`showOpenFilePicker()` / `FileSystemFileHandle.createWritable()`) as an
alternative local entry point, falling back to view-only where unsupported.
Rejected: this app's mobile-viability framing ([ADR-0003](./0003-v1-is-a-full-interactive-viewer.md))
makes iOS Safari a primary target, and that API's mobile support is exactly
the kind of platform-quirk minefield [ADR-0009](./0009-google-drive-oauth-and-search.md)
already burned significant time debugging for the Google Picker. Local-opened
plans stay scratch-only; if local save is wanted later, it is a new decision
with its own ADR, not an extension of this one.

**Upload local-opened plans to Drive as a save-as / import**, turning a "just
viewing a file from my phone's Downloads" flow into a Drive-upload flow.
Rejected as out of scope: it's a surprising behavior change for a flow that
today is purely local, and is really a separate import/migration feature, not
implied by "add save."

## Consequences

- **No new OAuth consent is needed.** [ADR-0009](./0009-google-drive-oauth-and-search.md)
  already requests the full `drive` scope (not `drive.file`), specifically
  because `drive.file`'s `files.list` is server-enforced to only see
  picker-granted/app-created files. That same full scope already permits
  `files.update` with new content, so write-back needs no scope change and no
  re-consent flow.
- **Serialization reuses the vendor's own `HomeRecorder`/`HomeXMLExporter`**
  (`vendor/sweethome3dts/src/HomeRecorder/HomeRecorder.js`), which already
  knows how to turn a live `Home` back into `.sh3d` zip bytes. This is the
  same "don't bypass the engine" reasoning as
  [ADR-0002](./0002-object-inspector-reuses-vendor-modify-controllers.md):
  reimplementing `.sh3d` serialization by hand risks silently-wrong output,
  not exceptions.
- **The access token used for the upload follows the existing pattern in
  `driveAuth.ts`**: obtained synchronously from the user's Save-button tap (a
  real user gesture), the same requirement recent-file reopens already have,
  since the implicit OAuth flow has no silent background refresh.
- A plan's Drive file ID (needed to call `files.update`) must be threaded from
  wherever it was opened (search result or recent-file reopen) through to the
  viewer, alongside the `modifiedTime` captured at load time that
  [ADR-0012](./0012-explicit-save-with-conflict-guard-and-new-baseline.md) uses for
  conflict detection.
