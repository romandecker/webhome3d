# webhome3d

A personal web app to view SweetHome3D (`.sh3d`) floor plans on mobile, for
checking measurements on the go. Plans live on Google Drive and are edited on
desktop with SweetHome3D; this app is a viewer (editing is planned but not
built yet).

Rendering engine: [SweetHome3DTS](https://github.com/FlySkyPie/SweetHome3DTS)
(GPL-2.0-or-later), vendored as a git submodule at `vendor/sweethome3dts` and
imported directly by source (not via its own build) so the app can use the
real `Home`/`PlanComponent`/`HomeComponent3D` model instead of a
reimplementation. Fine for personal, non-distributed use.

## Current status: building the real app

Touch viability has been confirmed (see "Touch-viability spike findings"
below) and the throwaway `spike/` page has been retired. The app now lives at
the repo root:

- `index.html` + `src/app/` — the real app shell: a `<file-picker-screen>`
  that hands a picked `File` to a `<plan-viewer-screen>`, which loads it via
  `src/engine/loadHome.ts` and mounts the plan/3D views via
  `src/engine/mountViewer.ts`. Picker ↔ viewer navigation pushes minimal
  browser history state so the back button/gesture returns to the picker.
  Default view is 2D top-down with a button to toggle to 3D (both views are
  mounted up front; only one is shown at a time). Two-finger trackpad
  pan/pinch-zoom on the 2D plan is also wired up (desktop use — the engine's
  own mouse-wheel handling didn't support it). A settings gear button opens
  a dialog for units (metric/imperial, default metric regardless of browser
  locale) and background-image display (hidden by default, with an opacity
  slider) — every control applies and persists to `localStorage`
  immediately on change.
- The picker screen has two file sources: a plain `<input type="file">`,
  and Google Drive (OAuth `drive` scope + a hand-rolled search UI against
  the Drive REST API — not the Google Picker, which never got past a blank
  dialog in testing, in either its official
  `@googleworkspace/drive-picker-element` web component form or a
  hand-rolled classic-API form) with a "Recent" list (up to 10 entries,
  `localStorage`-backed) for reopening previously opened Drive files without
  searching again. Needs a one-time manual Google Cloud Console setup before
  it works — see HANDOFF.md's "Google Drive integration decisions" for the
  steps and the design rationale (why the Picker was dropped entirely; why
  tokens are kept in memory only; why dead Recent entries are dropped
  silently).
- `.github/workflows/deploy.yml` — CI/CD: on every push to `main`, runs
  typecheck + tests, builds, then deploys to Cloudflare Pages
  (`webhome3d.pages.dev`) via `wrangler pages deploy`. No server-side
  component exists or is planned — see HANDOFF.md's "Deployment decisions"
  for why, and for the one-time manual Cloudflare/GitHub setup this
  pipeline needs before it can actually deploy.
- `src/engine/` — the typed wrapper boundary around the vendored engine.
- `fixtures/sample.sh3d` — the real multi-level fixture used by
  `scripts/spike-check.mjs` (fed through the file picker via Playwright, not
  served over HTTP).
- `public/lib/stroke.min.js` — required unconditionally by the engine itself
  (see comment in `index.html`), not spike-specific.

### Running it

```sh
nvm use 22.18.0
npm install
npm run dev            # serves the app at http://localhost:5173 (Vite's default)
node scripts/spike-check.mjs   # headless Playwright regression check w/ iPhone 13 profile
```

## Touch-viability spike findings

Before building the full app, this repo contained a throwaway spike
(`spike/`, now removed) that loaded a real `.sh3d` file into the engine and
validated whether its touch/gesture handling is usable on a phone — the
engine is a JSweet-transpile-derived port of a Java desktop app, so this was
unconfirmed going in. The findings below remain valid; `scripts/spike-check.mjs`
now drives the real app instead of the retired spike page.

### Findings

**Rendering: works.** `scripts/spike-check.mjs` loads `fixtures/sample.sh3d`
(a real multi-room, multi-level fixture) through the app's file picker and
confirms the viewer's status bar reports `Loaded "SweetHome3DExample6.sh3d"
— levels: 6, rooms: 15, walls: 44, furniture: 125, floor area: 245.1 m²` with
zero console errors, and screenshots show an actual rendered 2D floor plan
and 3D interior (not a blank canvas).

Getting there required working around several genuine bugs in the vendored
engine and its dependencies — see the code comments in
`src/engine/vendorGlobalCompat.ts`, `src/engine/loadHome.ts`,
`src/engine/viewFactory.ts`, `vite.config.ts`, and
`patches/@flyskypie+xml-sax-parser+0.1.2.patch` for full root-cause detail on
each. In short, in the order they had to be found and fixed:

1. `java.awt.BasicStroke is not a constructor` — the `@flyskypie/j4ts-awtgeom`
   npm package only declares `BasicStroke`'s *type*, it never implements it
   at runtime. The real implementation lives in a separate legacy file,
   `public/lib/stroke.min.js`, loaded via a plain non-module `<script>` tag
   in the vendor's own `index.html` — our spike's `index.html` was missing
   that script tag. Confirmed this isn't spike-specific: it's called
   unconditionally at module-load time (`PlanComponent.initStatics()`), so
   it would crash the vendor's own unmodified app too without that script.
2. `DefaultUserPreferences is not defined`, then `HomeURLContent is not
   defined`, then `ModelManager is not defined` — the vendored engine's
   ~60k-line `SweetHome3D.ts` monolith calls `new SomeClass(...)` on a
   handful of classes it never imports, apparently assuming they exist as
   globals (as the original non-modular JSweet output would have). The
   vendor already works around this exact problem for plain
   `UserPreferences` via `window.UserPreferences = UserPreferences;` — we
   mirror that pattern for the missed classes in
   `src/engine/vendorGlobalCompat.ts`.
3. Several missing `super()` calls in `@flyskypie/xml-sax-parser` (a
   dependency of the vendored engine, not the engine itself) — real ES class
   spec violations. Fixed via `patch-package`
   (`patches/@flyskypie+xml-sax-parser+0.1.2.patch`), wired to run on
   `npm install` via `postinstall`.
4. A Vite dependency-resolution ordering issue: the vendored submodule has
   its own nested `node_modules` with its own (unpatched) copies of the same
   packages, which Vite would otherwise resolve in preference to our patched
   root copies. Fixed with `resolve.dedupe` in `vite.config.ts`.
5. `invalid overload` constructing `HomeController`, then
   `this.viewFactory.createView3D is not a function` — our own
   `WebHome3DViewFactory` needed the same `__class`/`__interfaces` static
   tags the vendor's own `JSViewFactory` carries (JSweet's overload dispatch
   checks these at runtime, not TypeScript's structural types), and one
   method name in our hand-written ambient types
   (`src/engine/vendor-types.d.ts`) was a guess that turned out wrong
   (`createView3D`, not `create3DView`).
6. `Cannot read properties of undefined (reading 'isEmpty')` in
   `Wall3D.createWallGeometries` — a genuine JSweet inner-class transpile bug
   in the vendored `Wall3D.js`: `Wall3D.DoorOrWindowArea`'s real constructor
   logic is dead code, shadowed by a later class definition with no
   constructor at all. Patched at runtime in `vendorGlobalCompat.ts` by
   swapping in a corrected class, rather than editing the pinned submodule.

**Architectural finding, confirmed:** `PlanComponent` requires a real,
non-null `PlanController` to get *any* mouse/touch interactivity at all —
there is no lighter "view-only" plan controller in this engine.
`PlanController` is the same full edit-capable state machine used for both
viewing and editing. This validates the earlier decision to keep
state/save-path isolated so editing can bolt on later without a rewrite:
editing and interactive viewing are architecturally inseparable here anyway.

**Touch validation (synthetic, headless Chromium, iPhone 13 profile via
Playwright):**

| Gesture | Result |
|---|---|
| Drag/orbit on the 3D canvas | **Works** — camera visibly rotated between before/after screenshots. |
| Tap-to-select on the 2D plan | **Works** — tapped furniture visibly highlighted (color change) between before/after screenshots. |
| Single-finger drag/pan on the 2D plan | **Inconclusive in the synthetic test** — before/after screenshots were pixel-identical, likely because the drag started at the same point as the preceding tap, which had just selected an item there (probably read as a "move the selected item" drag rather than a "pan the view" drag). **Confirmed working on a real device** (see below). |

**Caveat:** synthetic `TouchEvent` dispatch in headless Chromium confirms the
app's own touch event handlers fire and produce an effect, but isn't a
substitute for real on-device testing. That real-device check has since been
done — see "Real-device confirmation" below — and all three gestures
(3D orbit-drag, 2D tap-select, 2D pan) work as expected on an actual phone,
including the plan pan that the synthetic test couldn't confirm.
Pinch-zoom (multi-touch) and gesture inertia/momentum were not specifically
exercised even in manual testing and remain unconfirmed.

### Real-device confirmation

Tested on an actual phone (Wi-Fi LAN, `vite --host`) against the spike page
and fixture that existed at the time: 3D orbit-drag, 2D tap-to-select, and 2D
single-finger pan all work as expected. Touch viability for this engine is
now considered confirmed — the spike has served its purpose, `spike/` has
been retired, and the project has moved on to building the full app (see
"Current status" above).

### Still to build (not part of the spike)

PWA/offline caching, level-switcher UI, and editing UI. See HANDOFF.md for
the current priority order.
