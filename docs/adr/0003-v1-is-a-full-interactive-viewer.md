# v1 is a full interactive plan viewer, not a stripped-down measurement tool

v1 scope is a full interactive plan viewer — 2D top-down plan by default, with
a toggle to 3D — not a minimal measurement-only tool. Measurement UX is: tap
objects (walls, rooms, furniture, doors, windows) for their built-in
dimensions, a free-form point-to-point measuring tool, and floor/room area in
m². Plans have multiple stories, so a floor/level switcher is required
(tracked as a GitHub issue, not yet built).

Editing is out of v1 but near-term, not distant-future: the user explicitly
needs to nudge furniture aside just to get a clean measurement. This means the
architecture must keep state/save-path isolated so editing bolts on later
without a rewrite — reinforced by the fact that the engine itself already
makes viewing and interactive editing inseparable at the interaction layer
(`PlanComponent` requires a real, edit-capable `PlanController` to get any
mouse/touch interactivity at all — see the "Touch-viability spike findings"
architectural finding in `README.md`). See
[ADR-0001](./0001-scratch-edits-are-ephemeral.md) for how the first editing
cut actually landed.

Offline is planned as a PWA caching the last-opened file(s) plus the app
shell, so the app works with weak/no signal on the go (tracked as a GitHub
issue, not yet built).

## Consequences

- Default view on open is 2D top-down; 3D is a toggle, not the default.
- Anything touching state or persistence should assume editing lands later —
  don't build viewer-only shortcuts that would need to be re-architected once
  scratch edits exist.
- Level switching and offline caching are committed scope, just not yet
  built — treat their absence as a backlog gap, not an open question.
