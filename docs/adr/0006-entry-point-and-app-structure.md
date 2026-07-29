# Entry point and app structure

The real app lives at the repo root: `index.html` (Vite's zero-config
default) plus app code under `src/app/`, alongside the existing
`src/engine/`. No custom Vite `root`/`build.outDir` is needed.

The touch-viability spike (`spike/`) is fully retired — deleted from the
working tree, not repurposed (its history stays in git). What it taught us
carried over into the real code (see `README.md`'s "Touch-viability spike
findings"), but the directory itself is gone.

`scripts/spike-check.mjs` was adapted, not retired along with `spike/`: it
drove the real app (feeding `fixtures/sample.sh3d` through the file picker's
`<input>` via Playwright's `setInputFiles`) instead of the deleted spike page.
This made it a stronger regression check, since it exercises production code
paths. It has since been migrated to an isolated `@playwright/test` suite
under `e2e/` (run via `npm run test:e2e`) — same idea, but each check is its
own independently-runnable test instead of one linear script with checks that
depended on state left behind by earlier ones. Kept around so a future
`vendor/sweethome3dts` submodule upgrade can be re-validated without
re-discovering the same rendering/touch bugs from scratch.

Picker → viewer navigation pushes a `history.pushState` entry, so the back
button/gesture returns to the picker. There's no real URL structure or
deep-linking yet — that's a separate, later question tied to Drive file IDs.

The picker's first working file source is a plain `<input type="file">`, not
Google Drive — Drive ([ADR-0009](./0009-google-drive-oauth-and-search.md))
comes later as an additive second source. Recent-files support is
deliberately *not* built for the local-file source: a local `File` handle
can't be silently re-opened without a fresh user gesture anyway (the File
System Access API could do it, but has ~no iOS Safari support — moot here
since the target device is Android/Chrome, but still not worth building
twice).

## Consequences

- New app chrome code goes under `src/app/`; new engine-wrapper code goes
  under `src/engine/`. There's no third top-level app directory to route
  around.
- The `e2e/` Playwright suite must keep working against the real
  picker/viewer flow — don't let it drift back into spike-only assumptions.
- Deep-linking to a specific file (e.g. a Drive file ID in the URL) is an open
  question, not yet decided.
