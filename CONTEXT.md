# webhome3d

A mobile web app for viewing — and scratch-editing — SweetHome3D floor plans
authored on desktop, so measurements can be checked on the go. The vocabulary
below deliberately tracks desktop SweetHome3D's own, so the phone app and the
desktop app say the same words about the same objects.

## Language

**Plan**:
A single `.sh3d` document: one home, with all its levels, walls, rooms and
furniture.
_Avoid_: Project, drawing, model, file

**Level**:
One storey of a plan. A plan has several; exactly one is selected at a time.
_Avoid_: Floor, storey

**Room**:
A closed polygon on a level that encloses an area — typically a room, but also
used for terraces or any area worth naming or measuring.
_Avoid_: Floor, zone, area

**Wall**:
A straight or arced segment between a start point and an end point, with a
thickness and a height.

**Furniture**:
A placed piece of furniture on a level, positioned by its centre with an
elevation above the floor. Doors and windows are furniture too.
_Avoid_: Object, item, piece

**Scratch edit**:
A modification to the in-memory plan that stays local until an explicit Save
— discarded on reload or on leaving the viewer if never saved. A plan opened
from a local file has no Save at all, so for it every edit is scratch,
permanently. See [ADR-0001](./docs/adr/0001-scratch-edits-are-ephemeral.md),
[ADR-0011](./docs/adr/0011-drive-write-back-uses-existing-scope-and-homerecorder.md),
[ADR-0012](./docs/adr/0012-explicit-save-with-conflict-guard-and-new-baseline.md).
_Avoid_: Unsaved change, draft, pending edit

**Drive provenance**:
The `{ id, name, modifiedTime }` of the Google Drive file a plan was opened
from, carried from the picker into the viewer for the life of the session.
`null` for a plan opened via the local file picker. See
[ADR-0011](./docs/adr/0011-drive-write-back-uses-existing-scope-and-homerecorder.md).
_Avoid_: Drive metadata, file info

**Measurement**:
A transient, point-to-point distance overlay on the 2D plan: the user places
a start and an end point, and sees the distance between them. It is never
written to the plan model — starting a new one or leaving Measurement mode
discards it entirely. Point placement snaps to the nearest wall endpoint,
room vertex, or furniture bounding-box corner by default; a snapping toggle
within the tool's own UI (not the global settings) can turn this off in
favor of the raw point under the pin, and always resets to on when
Measurement mode is (re-)entered.
_Avoid_: Dimension line (a real, persisted plan object — see the neutralised
types in ADR-0002), ruler, measure tool

**Aerial view**:
The top-down, orbiting camera (engine's `TopCamera`).
_Avoid_: Bird's-eye view, top-down view, plan camera

**Visitor view**:
The first-person, walk-through camera (engine's `ObserverCamera`).
_Avoid_: Walk mode, first-person view, observer view, FPS view

**Garden view**:
The third view of a plan, next to 2D and 3D. A walkable, realistic scene of the
house and its garden, with sun, seasons and stages. It uses its own renderer.
See [ADR-0014](./docs/adr/0014-garden-view-is-a-third-view-with-garden-data-in-the-plan.md)
and [the Garden view guide](./docs/garden-view.md).
_Avoid_: Garden walk, walkthrough, outdoor view, Gartenrundgang

**Garden data**:
The optional JSON stored inside a plan that holds what SweetHome3D cannot
express: stages, planting, terrain heights, fences, lights and viewpoints. It
never repeats a position or outline that the plan already holds.
_Avoid_: garten.json, garden file, sidecar

**Stage**:
A named state of the garden in time, for example "moving in" or "target". The
garden data of a plan defines its own list of stages. Exactly one is shown at a
time.
_Avoid_: Phase, version, level
