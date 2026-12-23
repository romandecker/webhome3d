# webhome3d

A personal web app to view SweetHome3D (`.sh3d`) floor plans on mobile, for
checking measurements on the go. Plans live on Google Drive and are edited on
desktop with SweetHome3D; this app is a viewer (editing is planned but not
built yet).

Rendering engine: [SweetHome3DTS](https://github.com/FlySkyPie/SweetHome3DTS)
(GPL-2.0-or-later), vendored as a git submodule at `vendor/sweethome3dts` and
imported directly by source (not via its own build) so the app can use the
real `Home`/`PlanComponent`/`HomeComponent3D` model instead of a
reimplementation.

The website gives this code to each visitor, so the GPL applies. webhome3d is
under the GPL, version 3 or later (`LICENSE`). Version 3, because the Apache 2.0
parts do not fit version 2. `public/licenses.html` lists all licences. It
links to this repository for the source code. Add new packages and assets to
that page, with their texts in `public/license-texts/`. This
repository is public: keep private plans and data out of it.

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
  searching again. A recent plan opens from its cached copy first, and the app
  then checks Drive for a newer version
  ([ADR-0015](./docs/adr/0015-recent-plans-open-from-the-cached-copy-first.md)).
  Needs a one-time manual Google Cloud Console setup before
  it works — see "Setting up Google Drive integration" below for the steps,
  and [ADR-0009](./docs/adr/0009-google-drive-oauth-and-search.md) for the
  design rationale (why the Picker was dropped entirely; why tokens are kept
  in `localStorage`; why dead Recent entries are dropped silently).
- `.github/workflows/deploy.yml` — CI/CD: on every push to `main`, runs
  typecheck + tests, builds, then deploys to Cloudflare Pages
  (`webhome3d.pages.dev`) via `wrangler pages deploy`. No server-side
  component exists or is planned — see
  [ADR-0008](./docs/adr/0008-cloudflare-pages-via-github-actions.md) for why,
  and "Deploying" below for the one-time manual Cloudflare/GitHub setup this
  pipeline needs before it can actually deploy.
- `src/engine/` — the typed wrapper boundary around the vendored engine.
- `fixtures/sample.sh3d` — the real multi-level fixture used by the `e2e/`
  Playwright suite (fed through the file picker via Playwright, not served
  over HTTP).
- `public/lib/stroke.min.js` — required unconditionally by the engine itself
  (see comment in `index.html`), not spike-specific.
- `public/lib/resources/localization*.json` — the engine's own
  `*Controller.*` string bundles, copied as-is from
  `vendor/sweethome3dts/public/lib/resources/`. `DefaultUserPreferences`
  fetches these lazily and synchronously at runtime, by fixed relative URL
  (`ZIPTools.getScriptFolder()` resolves to `/lib/`) rather than an import —
  omitting them throws the moment any vendor controller (e.g.
  `HomeFurnitureController`) is constructed. See issue #19.

### Running it

```sh
nvm use 22.18.0
npm install                     # root deps only — the submodule has its own
cd vendor/sweethome3dts && npm install && cd ../..   # submodule's own deps
npm run typecheck                # tsc --noEmit
npm test                         # vitest run
npm run dev                      # serves the app at http://localhost:5173 (Vite's default)
npx vite --host --port 5183      # if you need it reachable from a phone on the LAN
npm run test:e2e                 # headless Playwright regression suite w/ iPhone 13 profile
```

`http://localhost:5173` (plain `npm run dev`) is the actual default port —
`5183` is what the explicit `--port 5183` LAN-testing command above asks for,
and what `npm run test:e2e` also uses (`playwright.config.ts`'s `webServer`
starts and stops `vite --port 5183` automatically — no need to start the dev
server yourself first). Both ports are registered as OAuth origins (see
"Setting up Google Drive integration" below) since both get used in practice.

### Look

`src/app/theme.css` holds the shared look. It has the colour variables, radii,
shadows and the Figtree font. It also has the classes for buttons, fields,
dialogs, bottom bars and inspectors. The colours follow the system setting.

- Use the variables. Do not write new colour values in a component. The white
  of the plan is the exception.
- Use `ui-button` with `ui-button--primary` or `ui-button--outline`, `ui-field`,
  `ui-dialog` and `ui-icon`. Icons live in `src/app/icons.ts`.
- Take common button, field and dialog styles from the theme. Keep the rest in
  the `<style>` block of the component.
- The views start at `--bar-height`, the real height of the toolbar.
- The plan and the 3D scene stay white in dark mode. The engine reads the font
  and colours of `#home-plan`, so `viewerScreen.ts` sets them there.

### Deploying

CI/CD (`.github/workflows/deploy.yml`) auto-deploys every push to `main` to
Cloudflare Pages — see
[ADR-0008](./docs/adr/0008-cloudflare-pages-via-github-actions.md) for why
this shape. It won't succeed until this one-time setup is done, in the user's
own Cloudflare/GitHub accounts (nothing here can be done by an agent without
those credentials):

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

Once deployed, `https://webhome3d.pages.dev` becomes the domain to register as
an authorized JavaScript origin for the Drive OAuth client below — decide/
finalize the domain before building on top of it, since changing it later
means revisiting the OAuth config.

### Setting up Google Drive integration

See [ADR-0009](./docs/adr/0009-google-drive-oauth-and-search.md) for why this
is shaped the way it is. Manual one-time setup, in the user's own Google
account (nothing here can be done by an agent without it):

- Google Cloud Console: create a project (or reuse one), enable the "Google
  Drive API" under "APIs & Services" > "Library". (The "Google Picker API"
  enabled during the abandoned Picker attempts is no longer needed and can be
  disabled.)
- "APIs & Services" > "OAuth consent screen": user type "External". Add the full
  `.../auth/drive` scope under "Data access". Unlike `drive.file`, it is a
  restricted scope, and Google rejects the token request if it is not listed.
- Set the publishing status to "In production" ("Audience" > "Publish app").
  In "Testing", Google ends each user's approval
  [7 days after consent](https://support.google.com/cloud/answer/15549945), so
  the consent screen comes back every week.
- You do not need to submit the app for verification for personal use. Google
  lists an exception: you are the only user, or
  [only a few users that you know personally](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification)
  use the app. The "Google hasn't verified this app" warning remains, and a
  limit on the number of users applies. To continue, click "Advanced" > "Go to
  \[project name\] (unsafe)".
- "APIs & Services" > "Credentials": create an OAuth 2.0 Client ID (type "Web
  application") with authorized JavaScript origins for every dev port in use
  (`http://localhost:5173` and `http://localhost:5183` — see "Running it"
  above) and `https://webhome3d.pages.dev` (prod). One client ID covers all
  of them.
- The privacy policy and the terms are static pages: `public/privacy.html` and
  `public/terms.html`, served at `https://webhome3d.pages.dev/privacy` and
  `/terms`. Enter these links under "Branding". Update the privacy policy
  before the app stores or sends data in a new way.
- No API key or app ID needed — those were Picker-only requirements, no
  longer applicable.
- Fill in `GOOGLE_DRIVE_CLIENT_ID` in `src/app/googleDriveConfig.ts` with that
  value.

## Touch-viability spike findings

Before building the full app, this repo contained a throwaway spike
(`spike/`, now removed) that loaded a real `.sh3d` file into the engine and
validated whether its touch/gesture handling is usable on a phone — the
engine is a JSweet-transpile-derived port of a Java desktop app, so this was
unconfirmed going in. The findings below remain valid; the `e2e/` Playwright
suite now drives the real app instead of the retired spike page.

### Findings

**Rendering: works.** The `e2e/` Playwright suite loads `fixtures/sample.sh3d`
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

## Known gotchas found after the spike

Building the real app (past what the spike above exercised) surfaced more
genuine engine quirks, in the order they had to be found and fixed:

7. Toggling the 2D/3D view left the just-shown canvas blank (0×0) →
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
8. Re-loading a texture/furniture-model resource failed with
   `net::ERR_FILE_NOT_FOUND` on the same `blob:` URL used for the initial
   load → the engine treats embedded resources as zip-internal URLs resolved
   lazily *against the original home URL*, well after the initial parse
   resolves — it isn't a one-shot fetch-then-done. Revoking the `blob:` URL
   (via `URL.revokeObjectURL`) right after `loadHomeFromUrl`'s promise
   resolves breaks those later lookups. `src/app/viewerScreen.ts` only
   revokes the object URL in `disconnectedCallback` (i.e. when the viewer
   screen itself is torn down), not after the initial load.
9. Trackpad two-finger pan on the 2D plan only moved the view vertically, and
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
   `PlanComponent.moveView`/`convertPixelToLength` and `PlanController.zoom`
   were added to `vendor-types.d.ts` for this.
10. Background image opacity isn't configurable anywhere in the engine, and
    visibility is baked into an immutable value loaded from the file →
    `PlanComponent.paintBackgroundImage`
    (`vendor/sweethome3dts/src/PlanComponent.js`) hardcodes
    `setTransparency(g2D, 0.7)` — there's no parameter or preference for it —
    and `BackgroundImage.isVisible()` has no setter; the vendor's own toggle
    action works around that by constructing a whole new `BackgroundImage`
    with the flag flipped (`HomeController.doToggleBackgroundImageVisibility`
    in `SweetHome3D.ts`). Neither approach gives "hide by default, app-level
    toggle, configurable opacity" without mutating the loaded `Home` (see
    [ADR-0007](./docs/adr/0007-settings-are-app-level-and-live-applied.md)).
    Solved by fully replacing `paintBackgroundImage`
    (`backgroundImageOverride.ts`) rather than patching it — there was no
    smaller patch available since the opacity value and the visibility check
    are both inline in the one method body, not parameters/fields that could
    be overridden independently.

11. Furniture with a `.dae` model showed as a red box, and `ModelManager`
    reported "Unsupported 3D format". `DAELoader.js` calls `vec2` for texture
    coordinates, but it does not import `vec2`. The first `TEXCOORD` input
    threw "vec2 is not defined". `DAELoader` catches all parse errors and
    empties the scene, so the real error never showed. This also hit models
    that have no texture image, if they have texture coordinates. Fixed with a
    global `vec2` in `src/engine/modelLoaderCompat.ts`, which
    `vendorGlobalCompat.ts` imports. When a `.dae` model shows as a red box, first log
    the error that `parseEntryScene` catches.

### Still to build (not part of the spike)

PWA/offline caching, level-switcher UI, and editing UI — tracked as GitHub
issues.

Garden view shows a plan as a walkable garden scene. It can export and import
the garden data of a plan. It works offline after its first opening. See the
[Garden view guide](./docs/garden-view.md). The code is in `src/garden/`.

The e2e test `e2e/offline.spec.ts` makes its own production builds, because the
dev server has no service worker.
