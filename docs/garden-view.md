# Garden view

Garden view shows a plan as a realistic, walkable scene: the house, the garden,
the sun and the seasons. It works for every plan. A plan with garden data shows
more detail. See
[ADR-0014](./adr/0014-garden-view-is-a-third-view-with-garden-data-in-the-plan.md)
for the reasons.

## Where the data comes from

| Data | Source |
| --- | --- |
| Walls, doors, windows, rooms, furniture | Plan |
| Outlines of beds, gravel, paths and terraces | Plan (rooms) |
| Position, rotation and size of garden objects | Plan (furniture) |
| North direction and location for the sun | Plan (compass) |
| Stages, planting, surfaces, info texts | Garden data, linked to plan objects |
| Plot, terrain heights, drainage hollows | Garden data |
| Fences, lights, viewpoints | Garden data |
| Roofs, canopies, solar panels, facade colours | Garden data |
| Standard plants, object models, textures | Shipped with the app |

Rule: garden data never repeats a position or outline that the plan holds.

## How a scene is built

1. The user opens Garden view. The app loads the Garden view code and textures.
2. The app reads the garden data from the plan and checks it.
3. The app selects the objects of the current stage.
4. It calculates the terrain and paints the surfaces: lawn, soil, gravel, paving.
5. It converts the house and the furniture from the engine's 3D shapes.
6. It adds plants, garden objects, fences and lights.
7. It sets the sky and the sun for the month and the time.

A change of stage or month rebuilds the garden. A change of time only updates
the light. The scene uses the current plan, including scratch edits. The user
cannot edit objects in Garden view. An import, an undo and a redo change the
plan. Then the app builds the view anew. The stage, month, time and position
stay, if they still exist.

The view in the code offers `getStages`, `getStage`, `setStage`, `getMonth`,
`setMonth`, `getHour`, `setHour`, `getViewpoints`, `goToViewpoint`, `getPose`,
`setPose`, `getEyeHeight`, `getMower`, `getStats` and `getProblem`.

At the first visit, the view shows the default stage, the present month and the time
16:30. In winter, it starts earlier in the afternoon, so that the garden has
daylight. The visitor stands at
the first viewpoint. The month and time sliders change this.

The next visit goes on with the same stage, month, time and position. The app
keeps them on the device for each plan in Recent. So they also stay after a
reload of the page or of the plan. For a local file, they stay until the plan
closes.

### Sun and time

- The location, the time zone and the north direction come from the compass of
  the plan.
- The slider shows local time, from 05:00 to 23:00.
- A month stands for its 21st day. The difference to UTC is that of the time
  zone on this day. So summer time applies from April to October in Europe.
- If the time zone is not known, the longitude gives the difference.

### Rules for plan objects

- A room in the house keeps the floor of the engine. Its ceiling is as high as
  the lowest full wall at its sides.
- Rooms outdoors are paint on the ground. They paint in the order of the plan.
  So a room that a stage hides shows the room below.
- A wall of 20 cm or lower outdoors marks a line in the plan. It is not shown.
- Furniture of 2 cm or lower outdoors marks a place in the plan. It is not shown.
- A road of the plan outside the plot is not shown when the invented street is.
- The app does not load the model of an object that the garden draws itself.
- Textures and licences are in the app and in `public/license-texts/`.

### How the app selects the look of an object

1. Garden data has an entry for the object ID: use the type in that entry.
2. The name or catalog ID is a tree or a shrub: draw a seasonal plant. Use the
   species from the name, if the app knows it.
3. All other objects: show the 3D model from the plan.

### Plans without garden data

The scene has a flat lawn, a simple flat roof, sun and seasons. A building
gets no flat roof if furniture that reaches the top of its walls covers more
than half of it. So a
pitched roof that is furniture stays as it is. The app estimates
the plot from the size of the plan. The stage switch is hidden. There are no
invented neighbour houses.

## Features

- **Sun and sky:** real sun position for the month, time and location. Stars at
  night. Garden lights switch on at dusk.
- **Seasons:** leaf colours, blossom, fruit and bare trees for each month.
- **Movement in the scene:** wind in plants and grass, a robot mower on the lawn.
  Both stop if the device asks for reduced motion.
- **Stages:** a switch between the stages of the plan.
- **Viewpoints:** jump to saved places. One of them can be a bird's-eye view.
- **Map:** a small plan with the current position. Tap it to jump.
- **Names and info cards:** labels in the scene, and a text for a tapped object.
- **Eye height:** adult or child.
- **Collision:** walls, fences and large objects stop the visitor. Open doors do
  not.
- **Automatic quality:** the app lowers the resolution, then the amount of grass,
  if the frame rate is low.

### Controls

| Action | Phone and tablet | Computer |
| --- | --- | --- |
| Walk | Drag on the left side or on the joystick, or tap the ground | W A S D, or the up and down arrow keys |
| Look around | Drag on the right side | Click the scene, then move the mouse. Drag also works. |
| Turn | Drag on the right side | Q and E, or the left and right arrow keys |
| Run, jump | Not available | Shift, Space |
| Go up or down in a view from above | Swipe up or down with two fingers | Mouse wheel |
| Show info | Tap an object | Click with the crosshair on the object |
| Viewpoints | Buttons | Buttons, or keys 1 to 9 |
| Show names | Button | Button, or key N |
| Go to a place | Tap the map | Click the map |
| Child eye height, help | Button "More" | Button "More" |
| Export, import | Button "More" | Button "More" |
| Undo, redo | Buttons, if the plan has edits | Buttons, or the usual keys |
| Release the mouse | Not applicable | Esc |

While the mouse is captured, the left and right arrow keys step aside. The
first visit with a touch screen shows a short hint.

Walls, fences and large objects stop the visitor. Doors do not, if they stand
on the floor. Garage doors and fixed windows stop the visitor. A curved wall
counts as a straight one.

A device that draws fewer than four pictures per second also loses the wind
and the mower. The view then draws only after a change.

## Offline use

The app does not load Garden view at install. After the first opening with a
network connection, the device keeps the code and the textures. Garden view then
works offline.

An update of the app loads the new files of Garden view at once, if the device
used Garden view before. Then it deletes the old files. If the files do not
load, the old version of the app stays.

The service worker does this, see
[`gardenCachePlugin.ts`](../src/build/gardenCachePlugin.ts). The development
server has no service worker.

## Garden data

### Storage

Garden data is one JSON text in the plan-level property
`webhome3d.gardenData` in the `.sh3d` file. Drive, the offline cache and Save
handle it as part of the plan. There is no second file to maintain.

Desktop SweetHome3D keeps the property when it saves the plan.

### Change the garden data

1. Open Garden view. Tap "More", then "Export garden data". The app downloads
   `<plan name>-garden.json`.
2. Change the JSON file.
3. Tap "More", then "Import garden data", and choose the file.
4. Save the plan. Only plans from Google Drive have Save.

The app reads the file on the device and checks it first. It lists all errors
and warnings before the plan changes. With errors, nothing changes. Warnings
appear after the errors are fixed. With only warnings, you can import or cancel.
The file can be 2 MB at most.

An import is one edit of the plan. Undo and redo work as for other edits. A file
with the same data as the plan changes nothing. A plan from a local file has no
Save, so the import is lost when the plan closes. The exported file is a working
copy. You can delete it after you save.

A plan without garden data exports a start file. Its `objects` field is empty.
The field `planObjects` lists the IDs and names of rooms and furniture. It also
lists the IDs and ends of walls. Copy the IDs that you need into `objects`,
`roofs` or `facades`. The app ignores `planObjects`, so you can delete it.

If the stored data is not readable JSON, the export holds the stored text as it
is. So you can repair it.

### Effect of desktop edits

| Desktop edit | Result |
| --- | --- |
| Move or change a wall, bed or object | Garden view follows. No other step. |
| Rename an object | The link stays. |
| Add a tree or a shrub | It appears as a seasonal plant. |
| Add another object | It appears with its own 3D model. |
| Delete an object | Its entry has no effect. Import and export report it. |
| Delete an object and draw it again | It has a new ID. Link its entry again. |
| Move the house or change the plot | Check terrain, fences, lights, viewpoints and roofs. |

### Units

- `x` and `y` are in centimetres, as in SweetHome3D: x to the right, y down.
- Heights, widths and depths of garden elements are in centimetres.
- Terrain altitudes are in metres above sea level.
- Colours are `#rrggbb`. Months are 1 to 12.

### Top-level fields

All fields except `version` are optional.

| Field | Content |
| --- | --- |
| `version` | Format version. The first version is `1`. |
| `stages` | List of `{ id, label }`. The order is the order in the switch. |
| `defaultStage` | ID of the stage to show first. |
| `site` | `boundary` (plot outline), `streetEdge` (index of the boundary side at the street), `surroundings` (`true` adds invented neighbour houses, a street and trees). |
| `terrain` | `zeroAltitude` (floor level), `houseAltitude` (ground at the house), `edgeAltitudes` (list of `[x, y, altitude]` at the boundary), `hollows` (list of `{ line, width, depth }`). |
| `house` | `roofs`, `canopies`, `solarPanels`, `facades`, `chimneys`. See [House](#house). |
| `plants` | Plants that change or extend the standard plants. |
| `objects` | Details for plan objects. The key is the plan object ID. |
| `fences` | List of `{ type, height, lines, gates }`. Types: `chainLink`. `lines` is a list of point lists. `gates` is a list of `{ from, to }`. |
| `lights` | List of `{ type, x, y }`. Types: `spot`, `wall`, `bollard`, `uplight`. |
| `viewpoints` | List of `{ name, x, y, lookAt }`. Add `height` for a bird's-eye view. |

Fences, lights, hollows and entries in `objects` can also have `stages`, a list
of stage IDs. Without it, the element is in all stages. Fences and hollows can
have `name` and `info`.

### Entries in `objects`

| Field | Used for | Content |
| --- | --- | --- |
| `type` | All | See the list below. |
| `stages` | All | Stages in which the object is visible. |
| `info` | All | Text for the info card. The title is the name in the plan. |
| `surface` | `surface` | `gravel`, `crushedStone`, `paving`, `slabs`, `terraceTiles`, `concrete`. |
| `planting` | `bed` | Plant names with weights, for example `{ "Lavendel": 3 }`. |
| `underplanting` | `bed` | The same, for low plants between shrubs. |
| `density` | `bed` | `1` is normal. |
| `species` | `plant` | A plant name. |
| `scale` | `plant` | `1` is full size, `0.5` is a young plant. |

Types for rooms: `bed`, `surface`. Types for furniture: `plant`, `shed`,
`raisedBed`, `sandbox`, `trampoline`, `clothesDryer`, `mowerStation`,
`heatPump`, `cover`, `diningTable`, `lounge`, `car`.

`width` and `depth` are also possible. Use them only if one plan object stands
for two things. An example is a sandbox that later becomes a larger trampoline.
In a stage without a value, the size of the plan object is correct.

### Points

A point is `[x, y]`. An outline and a line are lists of points.

### House

The plan holds the walls. So roofs and facades name walls by their IDs and do
not repeat the outline. The plan has no canopies, panels or chimneys, so these
have their own positions.

| Field | Content |
| --- | --- |
| `roofs` | List of `{ walls, height }`. `walls` are the wall IDs of one building part. `height` is the top of its flat roof. |
| `facades` | List of `{ walls, color }`. A wall is in one facade only. |
| `canopies` | List of `{ outline, bottom, top }`. |
| `solarPanels` | List of `{ outline, moduleCount }`. They lie on the roof below them. |
| `chimneys` | List of `{ x, y }`. |

### Hollows

`terrain.hollows` is a list of `{ line, width, depth }`, all in centimetres.
If the plan also has a room for a hollow, its entry in `objects` holds only
`stages`.

### Values that differ by stage

Use `byStage` in place of a value. It works for `type`, `surface`, `scale`,
`info`, `planting`, `underplanting`, `width` and `depth`. A stage that is not
in `byStage` has no value.

```json
{ "surface": { "byStage": { "moveIn": "concrete", "target": "terraceTiles" } } }
```

### Plants

Each plant has a `form`: `cushion`, `grass`, `spike`, `umbel`, `foliage`,
`fern`, `shrub` or `tree`. Other fields: `height`, `width`, `leafColor`,
`flowerColor`, `flowerMonths` (`[from, to]`), `evergreen`, `autumnColor`,
`springColor`, `fruitColor`, `fruitMonths`.

The app has standard plants, listed in
[`standardPlants.ts`](../src/garden/standardPlants.ts). A new plant needs
`form`, `height`, `width` and `leafColor`.

### Example

The IDs are shortened.

```json
{
  "version": 1,
  "stages": [
    { "id": "moveIn", "label": "Zum Einzug" },
    { "id": "target", "label": "Zielbild" }
  ],
  "defaultStage": "target",
  "site": {
    "boundary": [[0, 0], [2000, 0], [2000, 3000], [0, 3000]],
    "streetEdge": 2,
    "surroundings": true
  },
  "terrain": {
    "zeroAltitude": 100.0,
    "houseAltitude": 99.9,
    "edgeAltitudes": [[0, 0, 99.2], [2000, 3000, 99.6]]
  },
  "objects": {
    "room-1d84": {
      "type": "bed",
      "stages": ["target"],
      "planting": { "Lavendel": 3, "Fetthenne": 2 },
      "info": "Einmal im Jahr zurückschneiden."
    },
    "pieceOfFurniture-77ab": {
      "type": { "byStage": { "moveIn": "sandbox", "target": "trampoline" } }
    },
    "pieceOfFurniture-90cd": {
      "type": "plant",
      "species": "Marille",
      "scale": { "byStage": { "moveIn": 0.5, "target": 1 } }
    }
  },
  "lights": [{ "type": "bollard", "x": 1200, "y": 2100, "stages": ["target"] }],
  "viewpoints": [{ "name": "Terrasse", "x": 300, "y": 1500, "lookAt": [900, 700] }]
}
```

### Checks

The app rejects a file with invalid JSON, an unknown `version` or a wrong value
type. It reports these problems, but still accepts the file:

- an object ID that is not in the plan
- an unknown stage, plant, type or surface (also a plant form, a light type or
  a fence type)
- a wall ID in `roofs` or `facades` that is not a wall of the plan
- a type that does not fit the plan object, for example `bed` on furniture
- a new plant without `form`, `height`, `width` or `leafColor`

The app ignores fields that it does not know.

If the stored garden data is not readable, Garden view shows a message and opens
as for a plan without garden data. It does not change the stored data.

## From `garten.json` to garden data

A one-time script converts the old file. It is not part of the app.

| `garten.json` | New place |
| --- | --- |
| `norden`, `breite`, `laenge` | Compass in the plan. The north direction of the plan stays. |
| `grundstueck` | `site.boundary`, `site.streetEdge`, `site.surroundings` |
| `gelaende` | `terrain` |
| `haus.baukoerper` | Outline: from the walls in the plan. Height and colour: `house.roofs`, `house.facades` |
| `haus.oeffnungen`, `haus.innenwaende` | Dropped. The plan has them. |
| `haus.vordaecher` | `house.canopies` |
| `haus.photovoltaik`, `haus.kamin` | `house.solarPanels`, `house.chimneys` |
| `pflanzen` | Standard plants in the app |
| `flaechen` | Rooms in the plan, plus `objects` with type `surface`. Type `mulde` becomes `terrain.hollows`. |
| `beete` | Rooms in the plan, plus `objects` |
| `objekte` | Furniture in the plan, plus `objects` |
| `zaeune`, `leuchten`, `blickpunkte` | `fences`, `lights`, `viewpoints` |
| `stufen` with `einzug`, `ziel` | `stages` with `moveIn`, `target` |
| `titel`, `stand`, `_hinweis` | Dropped. They describe the old file. |

The script adds plan objects that are missing: dining table, lounge, car, shaft
cover, forecourt, entrance path and gravel strips. The new furniture has simple
models. The new rooms come directly after the lawn room in the room list.
SweetHome3D shows the later room and cuts the earlier room, so they do not
overlap. A stage that hides a room must show the room below it again.

Run it with Node 23.6 or newer:

```sh
node scripts/convertGarden.ts plan.sh3d garten.json new-plan.sh3d report.txt
```

The script does not overwrite files. It stops if the plan already has garden
data. The report lists each old entry as linked, added, moved to garden data or
dropped. The new plan has only the `Home.xml` entry. Open it in a SweetHome3D
version that reads this entry, for example 7.5.
