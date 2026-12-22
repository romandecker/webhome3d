import { DefaultUserPreferences } from "sweethome3dts/UserPreferences";
import { URLContent, HomeURLContent } from "sweethome3dts/URLContent";
import { ModelManager } from "sweethome3dts/ModelManager";
import { Wall3D } from "sweethome3dts/Wall3D";
import { HomeXMLHandler, type SaxAttributes } from "sweethome3dts/SweetHome3D";
import "./modelLoaderCompat.js";

/**
 * Upstream gap workaround, applied once as a side effect.
 *
 * vendor/sweethome3dts/src/SweetHome3D.ts is a ~60k-line JSweet-transpiled
 * monolith that, in a handful of places, calls `new SomeClass(...)` or
 * `SomeClass.staticMethod(...)` on a class it never imports — code written
 * assuming that class exists as a global, the way the original (non-modular)
 * JSweet/Java output would have. It has only 5 import statements in the
 * entire file, one of which is a *commented-out* import of
 * `UserPreferences`/`DefaultUserPreferences` with the note "Due to circular
 * dependency this can't use this at the moment."
 *
 * The vendor works around exactly this for plain `UserPreferences` by doing
 * `window.UserPreferences = UserPreferences;` in
 * UserPreferences/UserPreferences.js (with a comment acknowledging the same
 * circular-dependency reason) — but they never did the same for:
 *   - `DefaultUserPreferences`: HomeXMLHandler's constructor falls back to
 *     `new DefaultUserPreferences(false, null)` when constructed with no
 *     preferences, which is exactly what HomeRecorder.readHome() always does
 *     (its getHomeXMLHandler() hardcodes `new HomeXMLHandler()`).
 *   - `URLContent` / `HomeURLContent`: used directly, with no import at all,
 *     while parsing <pieceOfFurniture> content references
 *     (HomeXMLHandler.parseContent).
 *   - `ModelManager`: used directly, with no import, in
 *     vendor/sweethome3dts/src/Ground3D.js's
 *     updateUndergroundAreasDugByFurniture() — hit whenever any furniture
 *     piece sits below floor level with a staircase cutout shape.
 *
 * Without this shim, loading and rendering a real .sh3d file throws (in
 * order encountered while building this spike): "DefaultUserPreferences is
 * not defined", then "HomeURLContent is not defined", then "ModelManager is
 * not defined". We mirror the vendor's own fix pattern here rather than
 * patching the pinned vendor submodule (vendor/sweethome3dts is a git
 * submodule pinned to a specific upstream commit).
 *
 * Import this module for its side effect before calling `loadHomeFromUrl`
 * or `mountViewer`.
 */
Object.assign(window as unknown as Record<string, unknown>, {
  DefaultUserPreferences,
  URLContent,
  HomeURLContent,
  ModelManager,
});

/**
 * Separate upstream bug (not a missing-import this time): JSweet transpiles
 * Java local/inner classes as a `static MethodNameSameAsTheInnerClassName(...)`
 * "constructor-shaped" method on the outer class, followed later in the file
 * by a *real* `class InnerClassName { ... }` with the actual methods, which
 * then gets assigned over the static property
 * (`Wall3D.DoorOrWindowArea = DoorOrWindowArea;`). For most such inner
 * classes the two halves agree. For `Wall3D.DoorOrWindowArea`
 * (vendor/sweethome3dts/src/Wall3D.js) they don't: the constructor-shaped
 * static method (which sets `this.area`/`this.doorsOrWindows`) is dead code
 * — `new Wall3D.DoorOrWindowArea(...)` actually invokes the later
 * `class DoorOrWindowArea`'s implicit *default* constructor, which sets
 * neither field. `getArea()` then returns `undefined`, and
 * `createWallGeometries()` crashes on `windowIntersection.getArea().isEmpty()`
 * the moment any wall has more than one door/window cut into it. Patched
 * here at runtime (rather than editing the pinned vendor submodule) by
 * replacing the class with a corrected one that actually stores the
 * constructor arguments.
 */
class FixedDoorOrWindowArea {
  private readonly area: unknown;
  private readonly doorsOrWindows: unknown;

  constructor(area: unknown, doorsOrWindows: unknown) {
    this.area = area;
    this.doorsOrWindows = doorsOrWindows;
  }

  getArea(): unknown {
    return this.area;
  }

  getDoorsOrWindows(): unknown {
    return this.doorsOrWindows;
  }
}
(Wall3D as unknown as { DoorOrWindowArea: unknown }).DoorOrWindowArea =
  FixedDoorOrWindowArea;

/**
 * Upstream bug: HomeXMLHandler.startElement decodes only the first `&quot;`,
 * `&lt;`, `&gt;` and `&amp;` of each attribute. The next Save then writes the
 * rest as literal text. This damages JSON, for example the garden data, and
 * names with two quotes. The SAX parser leaves exactly these four entities
 * as they are, so decode all of them in one pass.
 */
const ENTITIES: Record<string, string> = { quot: '"', lt: "<", gt: ">", amp: "&" };
const startElement = HomeXMLHandler.prototype.startElement;
HomeXMLHandler.prototype.startElement = function (uri, localName, name, attributes: SaxAttributes) {
  startElement.call(this, uri, localName, name, attributes);
  const decoded = this.attributes[this.attributes.length - 1]!;
  for (let i = 0; i < attributes.getLength(); i++) {
    decoded[attributes.getQName(i)] = attributes
      .getValue(i)
      .replace(/&(quot|lt|gt|amp);/g, (_, entity: string) => ENTITIES[entity]!);
  }
};
