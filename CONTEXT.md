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
A modification to the in-memory plan that is deliberately never saved —
discarded on reload or on leaving the viewer. See
[ADR-0001](./docs/adr/0001-scratch-edits-are-ephemeral.md).
_Avoid_: Unsaved change, draft, pending edit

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
