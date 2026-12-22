# Garden view is a third view, and garden data lives inside the plan

The separate project `gartenrundgang` shows one garden as a walkable three.js
scene. It reads a hand-written `garten.json`, and uses a `.sh3d` file only as an
overlay. This ADR moves that viewer into webhome3d as **Garden view**, for any
plan. The [Garden view guide](../garden-view.md) describes the behaviour and the
data format.

Status: accepted. Garden view shows the house and the garden, with all controls.
Export, import and offline use are open.

## Decisions

- **The plan is the only source of geometry.** Garden view builds the house, the
  furniture and the garden outlines from the live `Home`. Scratch edits are
  included.
- **Garden data is one plan-level property inside the `.sh3d`.** It holds only
  what the plan cannot express. It refers to plan objects by their ID, not by
  name.
- **Garden view is a third view next to 2D and 3D.** It has its own three.js
  renderer. Its code and textures load on first use. It frees its graphics
  memory when the user leaves it.
- **The house geometry comes from the vendored engine.** A converter reads the
  engine's 3D shapes and gives them to three.js. Roofs, canopies, solar panels
  and facade colours come from garden data.
- **Stages are a free list per plan.** They are not SweetHome3D levels.
- **The appearance of an object has three sources, in this order:** garden data,
  a plant guess from the name or catalog ID, the plan's own 3D model.
- **Garden data is edited by JSON export and import.** There is no editing UI in
  Garden view.
- **Code, field names and the interface are English.** Names and info texts of
  the user stay in their own language.

## Considered options

**Keep `garten.json` as the base and the plan as an overlay.** Rejected: there
are two sources of truth, and changes to the house do not show.

**A separate garden file next to the plan.** Rejected: the user must find, load,
cache and synchronise two files. This is hardest on a phone.

**Properties on each plan object.** Rejected: terrain, lights and viewpoints
have no plan object, so plan-level data is still necessary.

**Replace Visitor view.** Rejected: Garden view is heavier, and Visitor view is
faster for a quick check of a room.

**Rebuild the house by hand in three.js.** Rejected: it works for one house
only.

## Consequences

- A desktop edit needs no synchronisation. A test used the load and save code of
  desktop SweetHome3D 7.5. A 20 KB plan property and a room property survived
  two saves. The room ID did not change after a rename and a move.
- If the user deletes an object and draws it again, it gets a new ID. Its garden
  data entry must then be linked again.
- The converter is the main risk. It is known only from reading the engine code.
  Build it first as a prototype. If it fails, reopen the house decision.
- An import changes the plan, so it follows
  [ADR-0012](./0012-explicit-save-with-conflict-guard-and-new-baseline.md). A
  plan from a local file cannot keep the import, because it has no Save.
- [ADR-0013](./0013-editing-ui-stays-modify-only.md) stays valid. A one-time
  script adds the missing garden objects to the plan, not the app.
- three.js becomes a dependency of the app. The other views do not load it.
