import { vec2 } from "gl-matrix";

/**
 * Upstream gap workaround for .dae models, applied once as a side effect.
 *
 * vendor/sweethome3dts/src/DAELoader.js calls `vec2.fromValues(...)` for
 * texture coordinates, but it imports only `vec3` and `mat4`. The first
 * TEXCOORD input throws "vec2 is not defined". `DAELoader.parseEntryScene`
 * catches the error and empties the scene, so the only visible result is
 * "Unsupported 3D format" and a red box. A free name in a module resolves to
 * the global object, so a global `vec2` is enough.
 *
 * This module is separate from vendorGlobalCompat.ts, which imports it,
 * because that module cannot load in the unit tests.
 */
Object.assign(window as unknown as Record<string, unknown>, { vec2 });
