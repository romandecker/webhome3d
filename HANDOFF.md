# webhome3d — handoff notes

Personal project for Roman Decker: a web app to view (and eventually edit)
SweetHome3D `.sh3d` floor plans on mobile, to check measurements on the go.
Plans are authored on desktop with SweetHome3D and stored on Google Drive.

This file exists so a fresh session (or a fresh agent) can pick up exactly
where this one left off without re-deriving decisions or re-discovering
already-fixed bugs. Read this before re-reading the code.

## Status: spike phase complete, touch viability confirmed

The touch-viability spike (`spike/`) is done and validated on a real phone.
**Next up is building the full app** — see "Next steps" below. Do not
re-litigate the decisions in the "Agreed product decisions" section; they
came out of a dedicated requirements-grilling session with the user.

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
11. **Hosting**: Vercel or Netlify (static hosting, HTTPS, custom domain,
    git-push deploys). Not set up yet.
12. **Default view**: 2D top-down plan on open, toggle to 3D.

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
    `HomeDoorOrWindow`, `Level`, `HomeController`, `PlanController`,
    `HomeController3D`, `ViewFactory`, `HomeRecorder`,
    `UserPreferences`/`DefaultUserPreferences`, `PlanComponent`,
    `HomeComponent3D`, plus a few compat-shim-only modules).
  - `loadHome.ts` — `loadHomeFromUrl(url, onProgress?)`, wraps
    `HomeRecorder.readHome`. Works with `blob:` URLs from
    `URL.createObjectURL(file)` — the path Drive-downloaded files will use.
  - `viewFactory.ts` — `WebHome3DViewFactory`, mounts plan/3D views into
    caller-chosen container ids (the vendor's own `JSViewFactory` hardcodes
    `"home-plan"`/`"home-3D-view"`).
  - `mountViewer.ts` — wires `HomeController` + `WebHome3DViewFactory` +
    `DefaultUserPreferences` together.
  - `dimensions.ts` + `dimensions.test.ts` — pure, DOM-free dimension/area
    helpers, fully unit-tested (16 tests, Vitest). **This is the pattern to
    extend** for future measurement-related logic — keep it DOM-free and
    tested, same seam.
  - `vendorGlobalCompat.ts` — runtime patches/shims for genuine bugs in the
    vendored engine (see "Known gotchas" below). Read this file's comments
    before touching anything that touches the engine's globals.
- `spike/` — throwaway page (`index.html`, `main.ts`,
  `public/sample.sh3d`) that loads a real multi-level `.sh3d` fixture and
  renders it. **This is scaffolding for the de-risking spike, not the real
  app** — the real app will need its own entry point, picker UI, etc. It's
  fine to delete or heavily repurpose `spike/` once the full app's structure
  is decided.
- `scripts/spike-check.mjs` — Playwright script that loads the spike page
  under an iPhone 13 device profile and validates rendering + dispatches
  synthetic touch gestures. Kept as a reusable regression check if the
  vendored engine is ever upgraded.
- `patches/@flyskypie+xml-sax-parser+0.1.2.patch` — patch-package patch
  fixing real bugs in a dependency, applied via `postinstall`.
- `README.md` — user-facing status doc; has more narrative detail on the
  bugs found and fixed than this handoff file does. Read it too.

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
  `spike/index.html`'s `<script src="/lib/stroke.min.js">` (a legacy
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

## How to run right now

```sh
nvm use 22.18.0
npm install                     # root deps only — the submodule has its own
cd vendor/sweethome3dts && npm install && cd ../..   # submodule's own deps
npm run typecheck                # tsc --noEmit
npm test                         # vitest run — 16/16 should pass
npm run dev                      # serves spike/ at http://localhost:5183
npx vite --host --port 5183      # if you need it reachable from a phone on the LAN
node scripts/spike-check.mjs     # headless Playwright regression check
```

## Next steps, in the order they were agreed to matter

These are the pieces explicitly deferred until touch viability was
confirmed (it now is — see `README.md` "Real-device confirmation"). Roughly
in priority order, though feel free to re-sequence with the user if a
dependency argues otherwise:

1. **Decide the real app's entry point/structure**, replacing `spike/`'s
   throwaway wiring — likely still using `mountViewer`/`loadHome` from
   `src/engine/` as-is, but with a proper picker screen instead of a
   hardcoded `sample.sh3d` URL.
2. **Google Drive integration**: OAuth `drive.file` scope + Google Picker
   (per decision #5/#6/#7 above). `loadHomeFromUrl` already accepts any URL
   including `blob:`, so the Drive piece is "download the picked file's
   bytes, wrap in a Blob, `URL.createObjectURL`, pass to
   `loadHomeFromUrl`" — no changes needed to `src/engine/loadHome.ts` itself.
3. **Level switcher UI** (decision #3) — `Home.getLevels()` /
   `getSelectedLevel()` / `setSelectedLevel()` are already in
   `vendor-types.d.ts` and confirmed working (the spike fixture has 6
   levels).
4. **Recent-files list** (decision #6) — likely `localStorage`, no new engine
   API needed.
5. **PWA shell + offline caching** (decision #10).
6. **Hosting setup** on Vercel or Netlify (decision #11).
7. **Editing UI** — deliberately last; needs its own design pass on top of
   the confirmed-inseparable `PlanController` interaction model (see
   "Architectural finding" above), plus the Drive write-back flow.

## Where the requirements conversation lives

There is no separate spec doc — the product decisions above are the
complete record of that conversation. If something seems ambiguous or
under-specified, that's a real gap (not a doc you're missing) and worth a
quick clarifying question to the user rather than guessing.
