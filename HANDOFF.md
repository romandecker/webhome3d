# webhome3d — handoff notes

Personal project for Roman Decker: a web app to view (and eventually edit)
SweetHome3D `.sh3d` floor plans on mobile, to check measurements on the go.
Plans are authored on desktop with SweetHome3D and stored on Google Drive.

This file exists so a fresh session (or a fresh agent) can pick up exactly
where this one left off without re-deriving decisions or re-discovering
already-fixed bugs. Read this before re-reading the code.

## Status: entry point + settings + deploy CI built, local-file picker → viewer working

The touch-viability spike (`spike/`) is done, validated on a real phone, and
has been **retired — `spike/` no longer exists in the working tree** (its
history is still in git). The real app now lives at the repo root
(`index.html` + `src/app/`) with a working local-file picker → viewer flow,
trackpad-friendly pan/zoom, and a settings dialog (units, background image
visibility/opacity) persisted to `localStorage`. A GitHub Actions →
Cloudflare Pages deploy pipeline exists (`.github/workflows/deploy.yml`) but
needs one-time manual account setup before it'll actually deploy — see
"Deployment decisions" below. **Next up is Google Drive integration** — see
"Next steps" below. Do not re-litigate the decisions in the "Agreed product
decisions" section, the "Entry point/structure decisions" section, the
"Settings decisions" section, or the "Deployment decisions" section below;
all came out of dedicated sessions with the user (grilling sessions except
settings, which came from a direct, already-detailed feature request — see
that section for what was/wasn't asked about and why).

## Agreed product decisions (settled — do not re-ask)

1. **v1 scope**: full interactive plan viewer (2D top-down plan by default +
   3D toggle), not a stripped-down measurement-only tool.
2. **Measurement UX**: tap objects (walls, rooms, furniture, doors, windows)
   for built-in dimensions; a free-form point-to-point measuring tool; plus
   floor/room area in m².
3. **Multi-level**: needs a floor/level switcher — the user's plans have
   multiple stories.
4. **Editing**: not in v1, but near-term, not distant-future — the user
   explicitly needs to nudge furniture aside just to get a clean
   measurement. Architecture must keep state/save-path isolated so editing
   bolts on without a rewrite. (The engine itself already makes viewing and
   editing inseparable at the interaction layer — see "Architectural
   finding" below — which further supports building with this in mind from
   the start.)
5. **Google Drive**: OAuth `drive.file` scope + Google Picker. This scope
   only grants access to files the user explicitly picks (most
   privacy-respecting option), and also grants write access to those same
   files — useful once editing lands, no scope change needed later.
6. **File handling**: user switches between several `.sh3d` files often →
   needs a "recent files" list, not just a single last-opened file.
7. **Audience**: just the user. OAuth consent screen stays in Testing mode —
   no Google app verification needed.
8. **Engine**: [SweetHome3DTS](https://github.com/FlySkyPie/SweetHome3DTS)
   (GPL-2.0-or-later), vendored as a git submodule at `vendor/sweethome3dts`,
   imported directly by source. Fine for personal, non-distributed use.
   Explicitly **not** the `SweetHome3DJS-Core` repo — that one ships no
   renderer at all and no multi-level support.
9. **App chrome** (picker UI, level switcher, recent files, PWA shell — none
   built yet): **strict TypeScript**, plain JS/Web Components, deliberately
   **no React/Vue/Svelte** — avoids fighting the engine's own DOM ownership
   of the plan/3D canvases.
10. **Offline**: PWA caching the last-opened file(s) + app shell, so it
    works with weak/no signal on the go. Not built yet.
11. **Hosting**: ~~Vercel or Netlify~~ — superseded by the "Deployment
    decisions" section below (Cloudflare Pages). Kept here struck through
    rather than deleted so it's clear this was reconsidered, not forgotten.
12. **Default view**: 2D top-down plan on open, toggle to 3D.

## Entry point/structure decisions (settled — do not re-ask)

Came out of a dedicated grilling session once touch viability was confirmed;
these shape everything under "What's built so far" below.

1. **Local-file-first**: the picker's first working file source is a plain
   `<input type="file">`, not Google Drive. Drive (decision #5/#6) comes
   later as an additive second source. Recent-files support (decision #6) is
   deliberately *not* built for the local-file source — it's deferred in
   full until Drive integration lands, since a local `File` handle can't be
   silently re-opened without a fresh user gesture anyway (would need the
   File System Access API, which has ~no iOS Safari support — moot here
   since the target device is Android/Chrome, but still not worth building
   twice).
2. **`spike/` fully retired**: not repurposed — deleted from the working
   tree (history stays in git). What it taught us carried over into the real
   code, but the directory itself is gone.
3. **Root-level entry point**: `index.html` at the repo root (Vite's
   zero-config default) + app code under `src/app/`, alongside the existing
   `src/engine/`. No custom Vite `root`/`build.outDir` needed anymore.
4. **Minimal history handling**: picker → viewer pushes a `history.pushState`
   entry so the back button/gesture returns to the picker. No real URL
   structure/deep-linking yet — that's a separate, later question tied to
   Drive file IDs.
5. **`scripts/spike-check.mjs` adapted, not retired**: it now drives the real
   app (feeds `fixtures/sample.sh3d` through the file-picker's `<input>` via
   Playwright's `setInputFiles`) instead of the deleted spike page — this
   makes it a stronger regression check since it exercises production code.

## Settings decisions (settled — do not re-ask)

Came from a direct, already-fairly-specified feature request (units default,
a settings dialog, hide/show + opacity for the background image, persisted
to `localStorage`) — most of it wasn't ambiguous enough to warrant grilling.
One implicit call worth recording:

1. **"All units" includes our own status-bar floor-area readout, not just
   the engine's native plan labels.** The engine's own room-area labels
   (e.g. "265 sq ft") are governed by `UserPreferences`' unit setting, but
   the app's status bar text was a separate, hardcoded-metric readout we
   built ourselves (`getTotalFloorAreaM2`). Interpreted "switch **all**
   units" as meaning both surfaces should track the same setting
   consistently, not just the engine's — see `formatTotalFloorArea` in
   `dimensions.ts`.
2. **Background image visibility/opacity is an app-level display setting,
   not a mutation of the loaded Home.** The .sh3d file's own
   `BackgroundImage.isVisible()` flag is left untouched; our setting fully
   overrides whether it's drawn at all, regardless of what the file says.
   Chosen to avoid polluting the loaded `Home` object's state (relevant once
   editing/save lands — decision #4 in "Agreed product decisions") and
   because "we add a setting to show it" reads as our setting being
   authoritative, not a secondary toggle contingent on the file's own state.
3. **Settings apply and persist live, no separate Apply/Cancel step.** Every
   control in the settings dialog (unit radios, show-background-image
   checkbox, opacity slider) writes to `localStorage` and updates the
   mounted viewer immediately on change — matches wanting to see the effect
   (e.g. opacity) while adjusting it.
4. **The settings gear button lives only on the viewer screen**, not the
   picker — settings are about how the currently-open plan renders, and
   there's nothing to configure before a file is open.

## Deployment decisions (settled — do not re-ask)

Came out of a dedicated grilling session. Supersedes "Agreed product
decisions" #11 (Vercel/Netlify).

1. **No server-side component, now or after Drive integration.** Confirmed
   by code inspection (nothing in `src/` calls `fetch`/`XMLHttpRequest`/reads
   `process.env`) and by how Google's Picker/Drive API works for web apps:
   client-side OAuth via an authorized JavaScript origin, no client secret,
   `drive.file` scope token held entirely in the browser. The whole app can
   stay a static site.
2. **Host: Cloudflare Pages**, at the free `webhome3d.pages.dev` subdomain
   (no custom domain (yet) — see #5).
3. **Deploy mechanism: GitHub Actions builds, `wrangler pages deploy` pushes
   the built `dist/` — not Cloudflare's native git integration.** Cloudflare
   Pages' own git-clone-and-build step has community-reported flakiness with
   git submodules, which this repo has (`vendor/sweethome3dts`). GitHub
   Actions' `actions/checkout@v4` with `submodules: recursive` is solid.
   (Confirmed the user's own past successful use of Cloudflare's native git
   integration was on repos with no submodules, so that flakiness risk
   specifically hadn't been tested for this repo — that's why Actions was
   chosen over just trying native integration first.)
4. **Trigger: auto-deploy on every push to `main`, no manual gate.** Solo
   project — no separate release process to remember; Cloudflare Pages keeps
   deployment history for one-click rollback if needed.
5. **Access: fully public**, no Cloudflare Access gate. No data ever reaches
   a server (everything runs client-side off a local file or, later, a
   Drive token held in the browser), so there's no exposure risk from being
   public, and a `pages.dev` subdomain isn't guessable/discoverable.
6. **Quality gate: CI runs `npm run typecheck` and `npm test` before
   deploying; either failing blocks the deploy.** Cheap, and catches a
   broken push before it reaches the URL actually used on-device.
7. **Node version pinned to `22.18.0`** in CI (matches local dev — see "How
   to run right now") rather than a floating `22.x`, for reproducibility.

Implemented as `.github/workflows/deploy.yml`. Requires manual one-time setup
in the user's own Cloudflare/GitHub accounts (nothing here can be done by an
agent without those credentials):

- Cloudflare: create a scoped API token (My Profile → API Tokens → template
  "Edit Cloudflare Workers", or a custom token with `Account > Cloudflare
  Pages > Edit`) — not the Global API Key.
- Cloudflare: the Pages project must exist *before* the first CI run —
  `wrangler pages deploy` cannot auto-create a project non-interactively.
  Run once, locally: `wrangler login` then
  `wrangler pages project create webhome3d --production-branch=main`.
- GitHub: add repo secrets `CLOUDFLARE_API_TOKEN` and
  `CLOUDFLARE_ACCOUNT_ID` (Settings → Secrets and variables → Actions).
  Account ID is visible in the Cloudflare dashboard sidebar, or via
  `wrangler whoami`.

Once deployed, `https://webhome3d.pages.dev` becomes the domain to register
as an authorized JavaScript origin for the Drive OAuth client in "Next
steps" #1 below — decide/finalize the domain before building that, since
changing it later means revisiting the OAuth config.

## What's built so far

- Strict-TS/Vite/Vitest scaffold at the repo root (`package.json`,
  `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`).
- `vendor/sweethome3dts` — git submodule pinned at commit `9adccf7`. Its own
  `node_modules` needs `npm install` run inside it separately (submodules
  don't get that for free). Confirmed to `npm run build` cleanly on its own.
- `src/engine/` — the typed wrapper boundary around the untyped vendored
  engine:
  - `vendor-types.d.ts` — hand-written ambient types for the engine classes
    we actually use (`Home`, `Room`, `Wall`, `HomePieceOfFurniture`,
    `HomeDoorOrWindow`, `Level`, `BackgroundImage`, `HomeController`,
    `PlanController`, `HomeController3D`, `ViewFactory`, `HomeRecorder`,
    `UserPreferences`/`DefaultUserPreferences`, `LengthUnit`, `PlanComponent`
    (including a few of its private-ish internals — see
    `backgroundImageOverride.ts`), `HomeComponent3D`, plus a few
    compat-shim-only modules).
  - `loadHome.ts` — `loadHomeFromUrl(url, onProgress?)`, wraps
    `HomeRecorder.readHome`. Works with `blob:` URLs from
    `URL.createObjectURL(file)` — the path Drive-downloaded files will use.
  - `viewFactory.ts` — `WebHome3DViewFactory`, mounts plan/3D views into
    caller-chosen container ids (the vendor's own `JSViewFactory` hardcodes
    `"home-plan"`/`"home-3D-view"`).
  - `mountViewer.ts` — wires `HomeController` + `WebHome3DViewFactory` +
    `DefaultUserPreferences` together; attaches trackpad-friendly wheel
    handling (2D pan on both axes + `ctrlKey` pinch-to-zoom) that overrides
    the engine's own mouse-wheel-only behavior; applies the initial unit +
    background-image settings via `applyUnit`/`setBackgroundImageDisplaySettings`
    (see "Known gotchas" below for both). Returns `preferences` and
    `planView` on `MountedViewer` now too, so callers (the settings dialog)
    can change unit/background-image settings live without remounting.
  - `dimensions.ts` + `dimensions.test.ts` — pure, DOM-free dimension/area
    helpers, fully unit-tested. Exports `UnitSystem = "metric" | "imperial"`
    (the canonical definition — `settings.ts` re-exports it rather than
    redeclaring) and `formatTotalFloorArea(home, unit)` for the unit-aware
    status-bar readout. **This is the pattern to extend** for future
    measurement-related logic — keep it DOM-free and tested, same seam.
  - `backgroundImageSettings.ts` + `.test.ts` — pure, vendor-import-free
    (only type-only imports from the engine, erased at compile time) logic
    for the background-image display setting: `selectBackgroundImageToPaint`
    replicates the vendor's per-level-vs-home-level priority logic minus its
    `isVisible()` checks (see "Settings decisions" #2 above), fully
    unit-tested without needing a browser.
  - `backgroundImageOverride.ts` — the actual vendor-touching side effect:
    fully replaces `PlanComponent.prototype.paintBackgroundImage` (see
    "Known gotchas" below for why a full replacement, not a patch, was
    necessary). Deliberately kept separate from `backgroundImageSettings.ts`
    so the untestable (needs a real browser) part stays as thin as possible.
  - `vendorGlobalCompat.ts` — runtime patches/shims for genuine bugs in the
    vendored engine (see "Known gotchas" below). Read this file's comments
    before touching anything that touches the engine's globals.
- `index.html` + `src/app/` — the real app entry point (root-level, replaces
  the now-deleted `spike/`):
  - `main.ts` — bootstraps the engine-global side-effect imports (must run
    before anything that transitively imports the engine — see its top
    comment), registers the two custom elements, and wires
    picker → viewer switching with minimal `history.pushState`/`popstate`
    handling (see decision #4 above).
  - `pickerScreen.ts` — `<file-picker-screen>`, a plain `<input type="file">`
    that dispatches a bubbling `file-selected` CustomEvent with the picked
    `File`. Deliberately has no recent-files UI yet (see decision #1 above).
  - `viewerScreen.ts` — `<plan-viewer-screen>`, exposes `loadFile(file)`.
    Mounts both the 2D plan and 3D view up front via `mountViewer`, defaults
    to showing 2D (decision #12) with a button to toggle to 3D. **Toggling
    visibility also dispatches a synthetic `window` `"resize"` event** — see
    "Known gotchas" below for why this is load-bearing, not decorative. Also
    owns the settings gear button, loads/saves settings via `settings.ts`,
    and re-renders its status-bar text (`#updateStatusText`) whenever
    settings change so the floor-area unit stays in sync.
  - `settings.ts` — `AppSettings` (`unit`, `showBackgroundImage`,
    `backgroundImageOpacity`), `DEFAULT_SETTINGS` (metric, hidden, 70%
    opacity), `loadSettings`/`saveSettings` against `localStorage` (key
    `webhome3d.settings.v1`), storage injectable for testing — same
    DOM-free-seam pattern as `dimensions.ts`, fully unit-tested.
  - `settingsDialog.ts` — `<settings-dialog>`, wraps a native `<dialog>`
    (modal semantics, backdrop, Esc-to-close, top-layer rendering for free —
    no framework/z-index fighting needed). Every control applies and
    persists on change, no separate Apply/Cancel step (see "Settings
    decisions" #3 above).
- `fixtures/sample.sh3d` — the real multi-level `.sh3d` fixture (moved from
  the deleted `spike/public/`), used only by `scripts/spike-check.mjs` now
  (fed through the file picker via Playwright, not served over HTTP).
- `public/lib/stroke.min.js` — moved from the deleted `spike/public/lib/`;
  loaded by `index.html`. Required unconditionally by the engine itself, not
  spike-specific — see "Known gotchas" below.
- `scripts/spike-check.mjs` — Playwright script that drives the real app
  (not a spike page anymore) under an iPhone 13 device profile: feeds it
  `fixtures/sample.sh3d` via the file-picker's `<input>`, validates
  rendering, then dispatches synthetic touch gestures. Screenshots/results go
  to `.spike-check-out/` (gitignored). Kept as a reusable regression check if
  the vendored engine is ever upgraded.
- `patches/@flyskypie+xml-sax-parser+0.1.2.patch` — patch-package patch
  fixing real bugs in a dependency, applied via `postinstall`.
- `README.md` — user-facing status doc; has more narrative detail on the
  bugs found and fixed than this handoff file does. Read it too.
- `.github/workflows/deploy.yml` — CI/CD per the "Deployment decisions"
  section above: typecheck + test, then build, then `wrangler pages deploy`
  to Cloudflare Pages, on every push to `main`. **Won't succeed yet** until
  the manual one-time Cloudflare/GitHub setup listed in that section is
  done — that's on the user, not something to redo here.

## Architectural finding (confirmed, shapes future work)

`PlanComponent` (the 2D plan view) requires a real, non-null `PlanController`
to get *any* mouse/touch interactivity at all — there is no lighter
"view-only" controller in this engine. `PlanController` is the same
full edit-capable state machine used for both viewing and editing. This
means the "read-only now, editing later" split has to happen at the level of
*which operations we allow the user to trigger and whether we call the Drive
write API*, not at the level of "swap in a different, simpler controller."
Keep this in mind when designing the picker/read-only mode for v1 — the
underlying object graph is already edit-capable, so guard at the UI/action
layer, not by trying to construct a stripped-down controller.

## Known gotchas (don't rediscover these)

All documented in more detail in `README.md` and in code comments at the
cited files. Short version, in case you hit any of these symptoms again
(e.g. after upgrading the `vendor/sweethome3dts` submodule pin):

- `java.awt.BasicStroke is not a constructor` → need
  `index.html`'s `<script src="/lib/stroke.min.js">` (a legacy
  non-module script, not an npm package) loaded before any module that
  imports the engine. The `@flyskypie/j4ts-*` npm packages only declare
  `BasicStroke`'s *type*, never implement it at runtime.
- `X is not defined` for `DefaultUserPreferences`/`HomeURLContent`/
  `ModelManager` → the vendored `SweetHome3D.ts` monolith assumes some
  classes exist as globals. Fixed via `window.X = X` assignments in
  `src/engine/vendorGlobalCompat.ts`. If a new "is not defined" error shows
  up for a different class, the fix is almost certainly the same pattern.
- Missing `super()` calls crashing inside `@flyskypie/xml-sax-parser` → real
  spec violations in that dependency, fixed via the patch-package patch.
  If `npm install` ever seems to silently not apply it, check
  `postinstall` ran and re-run `npx patch-package` manually.
- Vite resolving the *submodule's own* nested `node_modules` copies of
  `@flyskypie/*`/`big.js`/`gl-matrix`/`jszip` instead of our patched root
  copies → `resolve.dedupe` in `vite.config.ts` forces the root copies. If
  a future upgrade adds a new shared dependency, it probably needs adding to
  that dedupe list too.
- `invalid overload` constructing `HomeController`, or
  `viewFactory.createView3D is not a function` → any custom `ViewFactory`
  implementation needs the same `static __class`/`static __interfaces`
  runttime tags the vendor's own `JSViewFactory.js` carries — JSweet's
  overload dispatch checks these at runtime, not TypeScript structural
  types. See `viewFactory.ts` for the exact tags needed.
- `Wall3D.DoorOrWindowArea` crash (`Cannot read properties of undefined
  (reading 'isEmpty')`) → a genuine JSweet inner-class transpile bug (dead
  constructor code shadowed by a later redefinition). Patched at runtime in
  `vendorGlobalCompat.ts` rather than touching the pinned submodule.
- Toggling the 2D/3D view leaves the just-shown canvas blank (0×0) →
  `PlanComponent`/`HomeComponent3D` only recompute their canvas size in
  response to a real `window` `"resize"` event (their own
  `windowResizeListener` calls `revalidate()`, which reads
  `clientWidth`/`clientHeight`). A CSS `display:none` → visible toggle alone
  doesn't fire that event, so a container hidden at construction time (or
  hidden then re-shown) gets stuck at whatever size it had while hidden.
  Fixed in `src/app/viewerScreen.ts`'s `#setMode` by dispatching a synthetic
  `window.dispatchEvent(new Event("resize"))` on every toggle. Discovered
  because the original spike showed both views permanently side-by-side and
  never exercised hide/show — this only surfaces once you have a real
  toggle.
- Re-loading a texture/furniture-model resource fails with
  `net::ERR_FILE_NOT_FOUND` on the same `blob:` URL used for the initial load
  → the engine treats embedded resources as zip-internal URLs resolved
  lazily *against the original home URL*, well after the initial parse
  resolves — it isn't a one-shot fetch-then-done. Revoking the `blob:` URL
  (via `URL.revokeObjectURL`) right after `loadHomeFromUrl`'s promise
  resolves breaks those later lookups. `src/app/viewerScreen.ts` only revokes
  the object URL in `disconnectedCallback` (i.e. when the viewer screen
  itself is torn down), not after the initial load.
- Trackpad two-finger pan on the 2D plan only moved the view vertically, and
  trackpad pinch-to-zoom didn't zoom at all → `PlanComponent`'s own wheel
  handler (bound directly on the inner `<canvas>`) collapses `deltaX` and
  `deltaY` into a single scalar applied to one axis (vertical unless Shift
  swaps it to horizontal) — built for a physical mouse wheel, not a
  trackpad's simultaneous two-axis deltas. Its Mac zoom shortcut also checks
  `metaKey`, but real trackpad pinch is reported by the browser as a wheel
  event with a synthesized `ctrlKey: true` (true on every platform,
  regardless of any physical key state) — so it never matched. Fixed in
  `src/engine/mountViewer.ts`'s `attachTrackpadGestures`: a capture-phase
  `wheel` listener on the plan's container intercepts and
  `stopPropagation()`s before the event ever reaches the engine's own
  canvas-level listener, then applies `PlanComponent.moveView(dx, dy)` with
  both real axes (same two-axis call touch drag already uses) for a plain
  wheel/pan, or `PlanController.zoom(factor)` when `ctrlKey` is set. The
  zoom factor divides the raw `deltaY` by 4 before exponentiating — matches
  `PlanComponent.js`'s own `mouseWheelMoved` calibration; using the raw
  delta directly makes a single pinch tick zoom by orders of magnitude.
  `PlanComponent.moveView`/`convertPixelToLength` and
  `PlanController.zoom` were added to `vendor-types.d.ts` for this (none
  were previously part of our typed surface).
- Background image opacity isn't configurable anywhere in the engine, and
  visibility is baked into an immutable value loaded from the file →
  `PlanComponent.paintBackgroundImage` (vendor/sweethome3dts/src/PlanComponent.js)
  hardcodes `setTransparency(g2D, 0.7)` — there's no parameter or preference
  for it — and `BackgroundImage.isVisible()` has no setter; the vendor's own
  toggle action works around that by constructing a whole new
  `BackgroundImage` with the flag flipped (see
  `HomeController.doToggleBackgroundImageVisibility` in `SweetHome3D.ts`).
  Neither approach gives us "hide by default, app-level toggle, configurable
  opacity" without mutating the loaded `Home`. Solved by fully replacing
  `paintBackgroundImage` (`backgroundImageOverride.ts`) rather than patching
  it — there was no smaller patch available since the opacity value and the
  visibility check are both inline in the one method body, not
  parameters/fields we could override independently.

## How to run right now

```sh
nvm use 22.18.0
npm install                     # root deps only — the submodule has its own
cd vendor/sweethome3dts && npm install && cd ../..   # submodule's own deps
npm run typecheck                # tsc --noEmit
npm test                         # vitest run — 33/33 should pass
npm run dev                      # serves the real app at http://localhost:5183
npx vite --host --port 5183      # if you need it reachable from a phone on the LAN
node scripts/spike-check.mjs     # headless Playwright regression check
```

## Next steps, in the order they were agreed to matter

The entry point/structure step is done (see "Entry point/structure
decisions" above). Roughly in priority order for what's left, though feel
free to re-sequence with the user if a dependency argues otherwise:

1. **Google Drive integration**: OAuth `drive.file` scope + Google Picker
   (per decision #5/#6/#7 above), added as a second file source alongside
   the existing local-file `<file-picker-screen>`. `loadHomeFromUrl` already
   accepts any URL including `blob:`, so the Drive piece is "download the
   picked file's bytes, wrap in a Blob, `URL.createObjectURL`, pass to
   `loadHomeFromUrl`" — no changes needed to `src/engine/loadHome.ts` itself.
   **Recent-files list (decision #6) belongs here too** — build it once,
   for Drive, rather than a throwaway local-file version first (see entry
   point/structure decision #1 above for why that was deferred).
2. **Level switcher UI** (decision #3) — `Home.getLevels()` /
   `getSelectedLevel()` / `setSelectedLevel()` are already in
   `vendor-types.d.ts` and confirmed working (the `fixtures/sample.sh3d`
   fixture has 6 levels).
3. **PWA shell + offline caching** (decision #10).
4. **Editing UI** — deliberately last; needs its own design pass on top of
   the confirmed-inseparable `PlanController` interaction model (see
   "Architectural finding" above), plus the Drive write-back flow.

## Where the requirements conversation lives

There is no separate spec doc — the "Agreed product decisions" and "Entry
point/structure decisions" sections above are the complete record of both
grilling conversations. If something seems ambiguous or under-specified,
that's a real gap (not a doc you're missing) and worth a quick clarifying
question to the user rather than guessing.
