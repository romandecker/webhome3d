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

## Current status: touch-viability spike

Before building the full app (file picker, level switcher, PWA shell), this
repo currently contains a throwaway spike (`spike/`) that loads a real
`.sh3d` file into the engine and validates whether its touch/gesture handling
is usable on a phone — the engine is a JSweet-transpile-derived port of a
Java desktop app, so this was unconfirmed going in.

### Running the spike

```sh
nvm use 22.18.0
npm install
npm run dev            # serves spike/ at http://localhost:5183
node scripts/spike-check.mjs   # headless Playwright check w/ iPhone 13 profile
```

### Findings

**Rendering: works.** `scripts/spike-check.mjs` loads
`spike/public/sample.sh3d` (a real multi-room, multi-level fixture) and
confirms `#status` reports `Loaded "SweetHome3DExample6.sh3d" — levels: 6,
rooms: 15, walls: 44, furniture: 125, floor area: 245.1 m²` with zero console
errors, and screenshots show an actual rendered 2D floor plan and 3D interior
(not a blank canvas).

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

Tested on an actual phone (Wi-Fi LAN, `vite --host`) against the same spike
page and fixture: 3D orbit-drag, 2D tap-to-select, and 2D single-finger pan
all work as expected. Touch viability for this engine is now considered
confirmed — the spike has served its purpose and the project can move on to
building the full app on this engine.

### Out of scope for this spike (future work)

Google Drive integration (OAuth `drive.file` + Picker), PWA/offline caching,
level-switcher UI, recent-files list, and any app-chrome UI framework
decisions are all deliberately not part of this spike.
