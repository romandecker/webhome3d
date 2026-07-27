# Settings are app-level, live-applied, and persisted to localStorage

The settings dialog (units, background-image visibility/opacity) applies and
persists every change live — no separate Apply/Cancel step. Every control
writes to `localStorage` (`settings.ts`, key `webhome3d.settings.v1`) and
updates the mounted viewer immediately, matching the need to see the effect
(e.g. opacity) while adjusting it. The settings gear button lives only on the
viewer screen, not the picker — settings are about how the currently-open
plan renders, and there's nothing to configure before a file is open.

Two settings needed a specific interpretation beyond the literal feature
request:

1. **"All units" includes the app's own status-bar floor-area readout, not
   just the engine's native plan labels.** The engine's own room-area labels
   are governed by `UserPreferences`' unit setting, but the status bar text is
   a separate, hardcoded-metric readout built by this app
   (`getTotalFloorAreaM2`). "Switch all units" was interpreted as both
   surfaces tracking the same setting consistently — see
   `formatTotalFloorArea` in `dimensions.ts`.
2. **Background-image visibility/opacity is an app-level display setting, not
   a mutation of the loaded `Home`.** The `.sh3d` file's own
   `BackgroundImage.isVisible()` flag is left untouched; the app's setting
   fully overrides whether it's drawn, regardless of what the file says. This
   avoids polluting the loaded `Home` object's state (relevant once editing
   lands — [ADR-0003](./0003-v1-is-a-full-interactive-viewer.md)) and keeps
   the app's setting authoritative rather than a secondary toggle contingent
   on the file's own state.

## Consequences

- Any new setting should default to the same live-apply, no-Cancel pattern
  unless there's a specific reason a control needs a staged/confirm step.
- Background-image display state must never be written back onto the loaded
  `Home`/`BackgroundImage` object, even after save/write-back exists.
- The engine has no native opacity control and no setter for
  `BackgroundImage.isVisible()` — `backgroundImageOverride.ts` fully replaces
  `PlanComponent.prototype.paintBackgroundImage` rather than patching it (see
  `README.md`'s "Known gotchas" for why a full replacement was necessary).
