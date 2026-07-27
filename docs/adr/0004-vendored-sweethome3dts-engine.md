# Rendering engine: vendored SweetHome3DTS submodule

The rendering engine is
[SweetHome3DTS](https://github.com/FlySkyPie/SweetHome3DTS) (GPL-2.0-or-later),
vendored as a git submodule at `vendor/sweethome3dts` and imported directly by
source (not via its own build), so the app can use the real
`Home`/`PlanComponent`/`HomeComponent3D` model instead of a reimplementation.
Fine for personal, non-distributed use.

Explicitly **not** the `SweetHome3DJS-Core` repo — that one ships no renderer
at all and no multi-level support, both of which this app needs (see
[ADR-0003](./0003-v1-is-a-full-interactive-viewer.md)).

## Consequences

- The vendored engine is untyped/JSweet-transpiled; `src/engine/` is the
  hand-written typed wrapper boundary around it (`vendor-types.d.ts` plus the
  loader/view-factory/mount modules).
- Upgrading the `vendor/sweethome3dts` submodule pin risks re-surfacing the
  engine bugs documented in `README.md`'s "Known gotchas" section — re-run
  `scripts/spike-check.mjs` after any pin bump.
- GPL-2.0-or-later licensing is acceptable only because this app is personal
  and not distributed; revisit if that ever changes.
